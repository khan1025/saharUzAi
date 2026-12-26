import React, { useState, useRef } from 'react';
import {
  Camera,
  Upload,
  Sparkles,
  Calendar,
  Layers,
  Package,
  Plus,
  CheckCircle2,
  AlertCircle,
  Clock,
  Tag,
} from 'lucide-react';
import { InboundReceiptItem, Product } from '../../../types';
import { db } from '../../../services/database';
import { smartScannerClientService } from '../../../services/smartScannerClientService';
import { OcrPackageResult } from '../../../server/product-scanner/types';
import { haptic } from '../../../utils/haptic';

interface ModeAiVisualScannerProps {
  branch: string;
  onAddItem: (item: InboundReceiptItem) => void;
  showToast: (msg: string, type?: 'success' | 'warning' | 'info' | 'error') => void;
}

export const ModeAiVisualScanner: React.FC<ModeAiVisualScannerProps> = ({
  branch,
  onAddItem,
  showToast,
}) => {
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<OcrPackageResult | null>(null);
  const [matchedProduct, setMatchedProduct] = useState<Product | null>(null);

  // Form fields based on AI extraction
  const [productName, setProductName] = useState('');
  const [barcode, setBarcode] = useState('');
  const [quantity, setQuantity] = useState<number>(1);
  const [unit, setUnit] = useState('dona');
  const [costPrice, setCostPrice] = useState<number>(0);
  const [salePrice, setSalePrice] = useState<number>(0);
  const [expiryDate, setExpiryDate] = useState('');
  const [mfgDate, setMfgDate] = useState('');
  const [lotNumber, setLotNumber] = useState('');

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = reader.result as string;
      setSelectedImage(dataUrl);
      setAnalysisResult(null);
      setMatchedProduct(null);

      // Automatically run AI analysis
      setIsAnalyzing(true);
      try {
        const result = await smartScannerClientService.processOcrPackage(dataUrl, file.type || 'image/jpeg');
        setAnalysisResult(result);

        if (result.success) {
          haptic.notification('success');
          if (result.productName) setProductName(result.productName);
          if (result.expirationDate) setExpiryDate(result.expirationDate);
          if (result.productionDate) setMfgDate(result.productionDate);
          if (result.lotNumber) setLotNumber(result.lotNumber);

          // Attempt to find existing product in database by name
          let found: Product | null = null;
          if (result.productName) {
            const q = result.productName.toLowerCase().trim();
            const all = db.getProducts();
            found = all.find((p) => {
              const name = (p.name_uz || p.name || '').toLowerCase();
              return name.includes(q) || q.includes(name);
            }) || null;
          }

          if (found) {
            setMatchedProduct(found);
            if (found.barcode) setBarcode(found.barcode);
            if (found.unit) setUnit(found.unit);
            setCostPrice(found.cost_price || (found as any).costPrice || 0);
            setSalePrice(found.price || 0);
          }

          showToast('Mahsulot qadog‘i AI orqali aniqlandi', 'success');
        } else {
          showToast('AI to‘liq aniqlay olmadi, ma’lumotlarni qo‘lda to‘ldiring', 'warning');
        }
      } catch (err: any) {
        showToast('AI skanerlashda xatolik', 'error');
      } finally {
        setIsAnalyzing(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCommitItem = () => {
    if (!productName.trim()) {
      showToast('Mahsulot nomi kiritilishi shart', 'warning');
      return;
    }

    const newItem: InboundReceiptItem = {
      id: `ai-item-${Date.now()}`,
      productId: matchedProduct?.id,
      productName: productName.trim(),
      barcode: barcode.trim() || undefined,
      quantity: Number(quantity) || 1,
      unit,
      costPrice: Number(costPrice) || 0,
      salePrice: Number(salePrice) || undefined,
      totalPurchaseAmount: (Number(quantity) || 1) * (Number(costPrice) || 0),
      expiryDate: expiryDate || undefined,
      manufactureDate: mfgDate || undefined,
      lotNumber: lotNumber || undefined,
      status: matchedProduct ? 'MATCHED' : 'NEEDS_REVIEW',
    };

    onAddItem(newItem);
    showToast(`"${newItem.productName}" kirim jadvaliga qo‘shildi`, 'success');

    // Reset
    setSelectedImage(null);
    setAnalysisResult(null);
    setMatchedProduct(null);
    setProductName('');
    setBarcode('');
    setQuantity(1);
    setCostPrice(0);
    setSalePrice(0);
    setExpiryDate('');
    setMfgDate('');
    setLotNumber('');
  };

  return (
    <div className="space-y-4">
      {/* Upload & AI Scanner Box */}
      <div className="p-6 bg-white dark:bg-slate-900 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 text-center relative overflow-hidden">
        <input
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleImageUpload}
          className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
        />
        <div className="flex flex-col items-center">
          <div className="w-14 h-14 rounded-2xl bg-purple-50 dark:bg-purple-950/40 text-purple-600 flex items-center justify-center mb-3">
            <Camera className="w-7 h-7" />
          </div>
          <h4 className="font-bold text-sm text-slate-800 dark:text-white">
            Mahsulot qadog‘i yoki yorlig‘ini rasmga oling
          </h4>
          <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
            AI avtomatik ravishda mahsulot nomi, yaroqlilik muddati, ishlab chiqarilgan sana va LOT raqamini ajratadi.
          </p>
          <div className="mt-3 px-4 py-2 bg-purple-600 text-white rounded-xl text-xs font-bold pointer-events-none flex items-center gap-2 shadow-md">
            <Sparkles className="w-4 h-4" />
            <span>Kamera / Rasm yuklash</span>
          </div>
        </div>
      </div>

      {/* Analysis Status */}
      {isAnalyzing && (
        <div className="p-4 bg-purple-50 dark:bg-purple-950/30 rounded-2xl border border-purple-200 dark:border-purple-800 flex items-center justify-center gap-3 text-purple-700 dark:text-purple-300 font-bold text-xs">
          <div className="w-4 h-4 border-2 border-purple-600 border-t-transparent rounded-full animate-spin" />
          <span>Gemini AI mahsulot qadog‘ini chuqur tahlil qilmoqda...</span>
        </div>
      )}

      {/* Extracted Details & Review */}
      {selectedImage && !isAnalyzing && (
        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex flex-col md:flex-row gap-4 items-start">
            {/* Image Preview */}
            <div className="w-full md:w-48 aspect-square rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0">
              <img src={selectedImage} alt="Scanned" className="w-full h-full object-contain" />
            </div>

            {/* Form Fields */}
            <div className="flex-1 space-y-3 w-full text-xs">
              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">
                  Mahsulot nomi (AI aniqlagan)
                </label>
                <input
                  type="text"
                  value={productName}
                  onChange={(e) => setProductName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-bold"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">Shtrix-kod</label>
                  <input
                    type="text"
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">Miqdor</label>
                  <input
                    type="number"
                    min="1"
                    value={quantity}
                    onChange={(e) => setQuantity(Number(e.target.value) || 1)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-black text-center"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">Birlik</label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-bold"
                  >
                    <option value="dona">Dona</option>
                    <option value="blok">Blok</option>
                    <option value="karobka">Karobka</option>
                    <option value="kg">Kg</option>
                    <option value="litr">Litr</option>
                  </select>
                </div>
              </div>

              {/* Expiration, Mfg, LOT */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-purple-50/50 dark:bg-purple-950/20 rounded-xl border border-purple-200 dark:border-purple-900/40">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">
                    Yaroqlilik muddati
                  </label>
                  <input
                    type="date"
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg font-bold"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">
                    Ishlab chiqarilgan
                  </label>
                  <input
                    type="date"
                    value={mfgDate}
                    onChange={(e) => setMfgDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg font-medium"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">LOT №</label>
                  <input
                    type="text"
                    value={lotNumber}
                    onChange={(e) => setLotNumber(e.target.value)}
                    placeholder="LOT-1234"
                    className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg font-mono font-bold"
                  />
                </div>
              </div>

              {/* Pricing */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">
                    Xarid narxi (so‘m)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={costPrice || ''}
                    onChange={(e) => setCostPrice(Number(e.target.value) || 0)}
                    placeholder="0"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-bold text-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">
                    Sotuv narxi (so‘m)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={salePrice || ''}
                    onChange={(e) => setSalePrice(Number(e.target.value) || 0)}
                    placeholder="0"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-bold text-emerald-600"
                  />
                </div>
              </div>

              {/* Submit */}
              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={handleCommitItem}
                  className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold flex items-center gap-1.5 shadow-md cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Kirim jadvaliga qo‘shish</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
