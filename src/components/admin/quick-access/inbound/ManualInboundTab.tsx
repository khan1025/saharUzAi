import React, { useState, useMemo } from 'react';
import {
  Search,
  Plus,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Barcode,
  Package,
  Layers,
  ImageIcon,
} from 'lucide-react';
import { Product, InboundReceiptItem } from '../../../../types';
import { db } from '../../../../services/database';
import { quickAccessService } from '../../../../services/quickAccessService';
import { getTashkentDateString } from '../../../../utils/tashkentDate';

interface ManualInboundTabProps {
  branch: string;
  supplier: string;
  onAddItem: (item: InboundReceiptItem) => void;
  stagedItems: InboundReceiptItem[];
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const ManualInboundTab: React.FC<ManualInboundTabProps> = ({
  branch,
  supplier,
  onAddItem,
  stagedItems,
  showToast,
}) => {
  const [isNewProductMode, setIsNewProductMode] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  // Form Fields
  const [quantity, setQuantity] = useState<number | ''>(10);
  const [costPrice, setCostPrice] = useState<number | ''>('');
  const [salePrice, setSalePrice] = useState<number | ''>('');
  const [expiryDate, setExpiryDate] = useState(
    new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10)
  );
  const [manufactureDate, setManufactureDate] = useState(() =>
    getTashkentDateString()
  );

  // New Product fields
  const [newName, setNewName] = useState('');
  const [newBarcode, setNewBarcode] = useState('');
  const [newCategory, setNewCategory] = useState('cat-kundalik');
  const [newUnit, setNewUnit] = useState('dona');
  const [newMinStock, setNewMinStock] = useState<number>(5);

  const categories = db.getCategories();
  const allProducts = db.getProducts();

  // Search filter
  const searchResults = useMemo(() => {
    if (!searchQuery.trim() || isNewProductMode) return [];
    const q = searchQuery.toLowerCase().trim();
    return allProducts
      .filter((p) => {
        const nameUz = (p.name_uz || p.nameUz || '').toLowerCase();
        const barcode = (p.barcode || '').toLowerCase();
        const sku = (p.sku || '').toLowerCase();
        return nameUz.includes(q) || barcode.includes(q) || sku.includes(q);
      })
      .slice(0, 8);
  }, [searchQuery, allProducts, isNewProductMode]);

  const handleSelectProduct = (p: Product) => {
    setSelectedProduct(p);
    setSearchQuery(p.name_uz || p.nameUz || '');
    setCostPrice(p.cost_price || p.costPrice || '');
    setSalePrice(p.price || '');
    setNewUnit(p.unit || 'dona');
  };

  const handleGenerateBarcode = async () => {
    const res = await quickAccessService.generateBarcode();
    if (res.success && res.barcode) {
      setNewBarcode(res.barcode);
      showToast(`Yangi EAN-13 shtrix-kod yaratildi: ${res.barcode}`, 'success');
    }
  };

  const handleAdd = () => {
    const qty = Number(quantity);
    if (!qty || qty <= 0) {
      showToast('Miqdorni to‘g‘ri kiriting (kamida 1)', 'error');
      return;
    }

    const cost = Number(costPrice) || 0;
    const sale = Number(salePrice) || (cost > 0 ? Math.round(cost * 1.25) : 0);

    if (!isNewProductMode && selectedProduct) {
      const item: InboundReceiptItem = {
        id: `staged-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        productId: selectedProduct.id,
        productName: selectedProduct.name_uz || selectedProduct.nameUz || 'Tovar',
        barcode: selectedProduct.barcode,
        sku: selectedProduct.sku,
        unit: selectedProduct.unit || 'dona',
        quantity: qty,
        costPrice: cost,
        salePrice: sale,
        expiryDate,
        manufactureDate,
        isNewProduct: false,
      };
      onAddItem(item);
      resetForm();
      showToast(`Ro‘yxatga qo‘shildi: ${item.productName}`, 'success');
    } else if (isNewProductMode) {
      if (!newName.trim()) {
        showToast('Mahsulot nomini kiritish shart!', 'error');
        return;
      }
      const item: InboundReceiptItem = {
        id: `staged-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        productName: newName.trim(),
        barcode: newBarcode.trim() || undefined,
        category: newCategory,
        unit: newUnit,
        quantity: qty,
        costPrice: cost,
        salePrice: sale,
        minStock: newMinStock,
        expiryDate,
        manufactureDate,
        isNewProduct: true,
      };
      onAddItem(item);
      resetForm();
      showToast(`Yangi tovar qo‘shildi: ${item.productName}`, 'success');
    } else {
      showToast('Avval mahsulotni tanlang yoki "Yangi tovar" rejimini yoqing', 'error');
    }
  };

  const resetForm = () => {
    setSelectedProduct(null);
    setSearchQuery('');
    setNewName('');
    setNewBarcode('');
    setCostPrice('');
    setSalePrice('');
  };

  const numCost = Number(costPrice) || 0;
  const numSale = Number(salePrice) || 0;
  const marginPercent =
    numCost > 0 && numSale > 0 ? Math.round(((numSale - numCost) / numCost) * 100) : 0;
  const profitSum = numSale - numCost;
  const oldCost = selectedProduct?.cost_price || selectedProduct?.costPrice || 0;
  const isCostIncreased = oldCost > 0 && numCost > oldCost;

  return (
    <div className="space-y-4">
      {/* Mode Switcher */}
      <div className="flex items-center justify-between bg-stone-100 p-1.5 rounded-2xl">
        <button
          type="button"
          onClick={() => {
            setIsNewProductMode(false);
            resetForm();
          }}
          className={`flex-1 py-2 text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
            !isNewProductMode
              ? 'bg-white text-stone-900 shadow-xs'
              : 'text-stone-500 hover:text-stone-800'
          }`}
        >
          <Search className="w-3.5 h-3.5 text-blue-600" />
          <span>Mavjud tovarlar bazasidan qidirish</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setIsNewProductMode(true);
            resetForm();
          }}
          className={`flex-1 py-2 text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
            isNewProductMode
              ? 'bg-white text-stone-900 shadow-xs'
              : 'text-stone-500 hover:text-stone-800'
          }`}
        >
          <Plus className="w-3.5 h-3.5 text-emerald-600" />
          <span>Yangi tovar yaratish</span>
        </button>
      </div>

      {/* MODE 1: SEARCH EXISTING PRODUCT */}
      {!isNewProductMode && (
        <div className="space-y-3">
          <div className="relative">
            <label className="block text-xs font-bold text-stone-700 mb-1">
              Tovarni nomi, shtrix-kodi yoki artikul (SKU) bo‘yicha qidiring:
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Masalan: Sut, 47800..., SKU-123..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (selectedProduct) setSelectedProduct(null);
                }}
                className="w-full pl-9 pr-3 py-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-blue-500 shadow-2xs"
              />
            </div>

            {/* Suggestions Dropdown */}
            {searchResults.length > 0 && !selectedProduct && (
              <div className="absolute z-20 top-full left-0 right-0 mt-1 bg-white border border-stone-200 rounded-xl shadow-xl divide-y divide-stone-100 max-h-56 overflow-y-auto">
                {searchResults.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSelectProduct(p)}
                    className="w-full text-left p-2.5 hover:bg-blue-50/70 flex items-center justify-between cursor-pointer transition-colors"
                  >
                    <div>
                      <div className="text-xs font-bold text-stone-900">
                        {p.name_uz || p.nameUz}
                      </div>
                      <div className="text-[10px] text-stone-500 font-mono">
                        Barcode: {p.barcode || 'Yo‘q'} • SKU: {p.sku || '-'}
                      </div>
                    </div>
                    <div className="text-right text-xs">
                      <div className="font-bold text-stone-900">
                        {p.stock_quantity || 0} {p.unit || 'dona'}
                      </div>
                      <div className="text-[10px] text-stone-400">
                        {(p.cost_price || p.costPrice || 0).toLocaleString()} so‘m
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Selected Product Card */}
          {selectedProduct && (
            <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4 space-y-3 animate-in fade-in duration-200">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  {selectedProduct.image ? (
                    <div className="w-16 h-16 rounded-xl bg-white border border-stone-200 p-1 shrink-0 flex items-center justify-center overflow-hidden shadow-2xs">
                      <img
                        src={selectedProduct.image}
                        alt={selectedProduct.name_uz || selectedProduct.nameUz}
                        className="max-h-full max-w-full object-contain"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=200&auto=format&fit=crop&q=80';
                        }}
                      />
                    </div>
                  ) : (
                    <div className="w-16 h-16 rounded-xl bg-stone-100 border border-dashed border-stone-300 p-1 shrink-0 flex flex-col items-center justify-center text-stone-400">
                      <ImageIcon className="w-6 h-6" />
                      <span className="text-[9px] font-bold mt-0.5">Rasm yo‘q</span>
                    </div>
                  )}
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-emerald-600 text-white text-[10px] font-black rounded-full uppercase">
                        <CheckCircle2 className="w-3 h-3" />
                        Tanlangan mahsulot
                      </span>
                      {selectedProduct.image_verification_status === 'ADMIN_APPROVED' ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                          ✅ Rasm tasdiqlangan
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                          ⚠️ Rasm tasdiqlanmagan
                        </span>
                      )}
                    </div>
                    <h4 className="text-sm font-black text-stone-900 mt-1">
                      {selectedProduct.name_uz || selectedProduct.nameUz}
                    </h4>
                    <div className="text-xs text-stone-500 font-mono">
                      Barcode: {selectedProduct.barcode || 'Mavjud emas'} • Birlik: {selectedProduct.unit || 'dona'}
                    </div>
                  </div>
                </div>

                <div className="text-right bg-white px-3 py-2 rounded-xl border border-emerald-200 shadow-2xs shrink-0">
                  <div className="text-[10px] font-bold text-stone-400 uppercase">Ombordagi qoldiq</div>
                  <div className="text-sm font-black text-emerald-950">
                    {selectedProduct.stock_quantity || 0} {selectedProduct.unit || 'dona'}
                  </div>
                </div>
              </div>

              {isCostIncreased && (
                <div className="bg-amber-50 border border-amber-200 p-2.5 rounded-xl text-xs text-amber-900 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                  <span>
                    <b>Kelish narxi oshgan!</b> Oldingi: {oldCost.toLocaleString()} so‘m → Yangi: {numCost.toLocaleString()} so‘m.
                  </span>
                </div>
              )}

              {/* Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                    Kelgan miqdor *
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value ? Number(e.target.value) : '')}
                    placeholder="20"
                    className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-black text-stone-900 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                    Yangi kelish narxi (tannarx)
                  </label>
                  <input
                    type="number"
                    value={costPrice}
                    onChange={(e) => setCostPrice(e.target.value ? Number(e.target.value) : '')}
                    placeholder="8000"
                    className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-bold text-stone-900 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                    Sotish narxi
                  </label>
                  <input
                    type="number"
                    value={salePrice}
                    onChange={(e) => setSalePrice(e.target.value ? Number(e.target.value) : '')}
                    placeholder="10000"
                    className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-bold text-stone-900 focus:outline-none focus:border-emerald-500"
                  />
                  {numCost > 0 && numSale > 0 && (
                    <div className="text-[10px] font-bold text-emerald-700 mt-1">
                      Marja: {marginPercent}% • Foyda: {profitSum.toLocaleString()} so‘m
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                    Yaroqlilik muddati *
                  </label>
                  <input
                    type="date"
                    required
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-medium focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-emerald-200">
                <div className="text-xs text-stone-600">
                  Jami: <b>{((Number(quantity) || 0) * (Number(costPrice) || 0)).toLocaleString()} so‘m</b>
                </div>
                <button
                  type="button"
                  onClick={handleAdd}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-sm transition-transform active:scale-95"
                >
                  <Plus className="w-4 h-4" />
                  <span>Qabul qilish ro‘yxatiga qo‘shish</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODE 2: CREATE NEW PRODUCT */}
      {isNewProductMode && (
        <div className="bg-stone-50 border border-stone-200 rounded-2xl p-4 space-y-3 animate-in fade-in duration-200">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-emerald-600 text-white text-[10px] font-black rounded-full uppercase tracking-wider">
              <Sparkles className="w-3 h-3" />
              Yangi tovar kartochkasi
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                Mahsulot nomi *
              </label>
              <input
                type="text"
                required
                placeholder="Masalan: Nestle Sut 1L 3.2%"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-bold text-stone-900 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1 flex items-center justify-between">
                <span>Shtrix-kod</span>
                <button
                  type="button"
                  onClick={handleGenerateBarcode}
                  className="text-[10px] text-blue-600 hover:underline flex items-center gap-1 font-bold"
                >
                  <Sparkles className="w-3 h-3" />
                  Generatsiya
                </button>
              </label>
              <input
                type="text"
                placeholder="47800..."
                value={newBarcode}
                onChange={(e) => setNewBarcode(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-mono focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                Kategoriya
              </label>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-semibold focus:outline-none"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name_uz || c.nameUz}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                O‘lchov birligi
              </label>
              <select
                value={newUnit}
                onChange={(e) => setNewUnit(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-semibold focus:outline-none"
              >
                <option value="dona">Dona</option>
                <option value="kg">Kilogramm (kg)</option>
                <option value="litr">Litr (l)</option>
                <option value="quti">Quti (korobka)</option>
                <option value="blok">Blok</option>
                <option value="pachka">Pachka</option>
                <option value="metr">Metr</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                Kelgan miqdor *
              </label>
              <input
                type="number"
                min="1"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value ? Number(e.target.value) : '')}
                placeholder="20"
                className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-black text-stone-900 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                Kelish narxi (tannarx)
              </label>
              <input
                type="number"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value ? Number(e.target.value) : '')}
                placeholder="8000"
                className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-bold text-stone-900 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                Sotish narxi
              </label>
              <input
                type="number"
                value={salePrice}
                onChange={(e) => setSalePrice(e.target.value ? Number(e.target.value) : '')}
                placeholder="10000"
                className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-bold text-stone-900 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                Minimal qoldiq (Reorder nuqtasi)
              </label>
              <input
                type="number"
                min="1"
                value={newMinStock}
                onChange={(e) => setNewMinStock(Number(e.target.value) || 5)}
                className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-semibold focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                Yaroqlilik muddati *
              </label>
              <input
                type="date"
                required
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-medium focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end pt-2 border-t border-stone-200">
            <button
              type="button"
              onClick={handleAdd}
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-sm transition-transform active:scale-95"
            >
              <Plus className="w-4 h-4" />
              <span>Yangi mahsulotni ro‘yxatga qo‘shish</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
