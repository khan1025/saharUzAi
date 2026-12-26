import React, { useState, useEffect, useRef } from 'react';
import { PackagePlus, X, Save, AlertCircle, Barcode, DollarSign, Tag, Layers, Check } from 'lucide-react';
import { stockIntakeService } from '../../../services/stockIntakeService';
import { db } from '../../../services/database';
import { Product } from '../../../types';
import { haptic } from '../../../utils/haptic';

interface InlineProductCreateModalProps {
  isOpen: boolean;
  initialBarcode?: string;
  initialName?: string;
  supplierId?: string;
  onCreated: (product: Product) => void;
  onClose: () => void;
}

export const InlineProductCreateModal: React.FC<InlineProductCreateModalProps> = ({
  isOpen,
  initialBarcode = '',
  initialName = '',
  supplierId,
  onCreated,
  onClose,
}) => {
  const [name, setName] = useState(initialName);
  const [barcode, setBarcode] = useState(initialBarcode);
  const [categoryId, setCategoryId] = useState('');
  const [brand, setBrand] = useState('SAHAR.UZ');
  const [costPrice, setCostPrice] = useState<number | ''>('');
  const [salePrice, setSalePrice] = useState<number | ''>('');
  const [unit, setUnit] = useState('dona');
  const [packageType, setPackageType] = useState('blok');
  const [unitsPerPackage, setUnitsPerPackage] = useState<number>(12);
  const [volumeOrWeight, setVolumeOrWeight] = useState('');
  const [categories, setCategories] = useState<Array<{ id: string; name_uz: string }>>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const formRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setName(initialName);
      setBarcode(initialBarcode);
      setError(null);
      const allCats = db.getCategories() || [];
      setCategories(allCats.map((c) => ({ id: c.id, name_uz: c.name_uz || c.nameUz || 'Kategoriya' })));
      if (allCats.length > 0 && !categoryId) {
        setCategoryId(allCats[0].id);
      }
    }
  }, [isOpen, initialBarcode, initialName]);

  if (!isOpen) return null;

  const handleInputFocus = (e: React.FocusEvent<HTMLInputElement | HTMLSelectElement>) => {
    // Ensure active input remains visible above mobile keyboard
    setTimeout(() => {
      e.target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 250);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Mahsulot nomi kiritilishi shart');
      haptic.notification('warning');
      return;
    }
    const cost = Number(costPrice) || 0;
    const sale = Number(salePrice) || 0;

    setIsLoading(true);
    setError(null);
    try {
      const res = await stockIntakeService.inlineCreateProduct({
        name_uz: name.trim(),
        barcode: barcode.trim() || undefined,
        category_id: categoryId,
        brand: brand.trim(),
        price: sale,
        cost_price: cost,
        unit,
        package_type: packageType,
        units_per_package: unitsPerPackage,
        volume_or_weight: volumeOrWeight.trim() || undefined,
        supplier_id: supplierId,
      });

      haptic.notification('success');
      onCreated(res.product);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Mahsulotni yaratishda xatolik');
      haptic.notification('error');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150 overscroll-contain"
      onClick={(e) => {
        // Prevent accidental close when clicking inside
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl shadow-2xl max-w-lg w-full border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[92vh] sm:max-h-[85vh] animate-in slide-in-from-bottom-4 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 bg-gradient-to-r from-red-600 to-rose-700 text-white flex items-center justify-between shrink-0 shadow-sm">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-white/20 rounded-xl">
              <PackagePlus className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="font-bold text-sm">Yangi Mahsulot Yaratish (Inline)</h3>
              <p className="text-[11px] text-white/80">Katalogni kengaytirish va kirimga qo‘shish</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-white/80 hover:text-white p-2 rounded-xl hover:bg-white/10 active:scale-95 transition-all cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="p-3 bg-red-50 dark:bg-red-950/40 border-b border-red-200 dark:border-red-900/40 text-red-700 dark:text-red-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="font-medium">{error}</span>
          </div>
        )}

        {/* Form Body - scrollable with iOS keyboard friendly 16px text sizes */}
        <form
          ref={formRef}
          onSubmit={handleSubmit}
          className="p-4 space-y-4 overflow-y-auto flex-1 text-xs"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {/* Product Name */}
          <div>
            <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1 text-xs">
              Mahsulot nomi <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              onFocus={handleInputFocus}
              placeholder="Masalan: Coca-Cola 0.5 L Original"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-bold text-slate-900 dark:text-white text-base sm:text-xs focus:ring-2 focus:ring-red-500 focus:border-red-500 outline-hidden transition-all shadow-xs"
            />
          </div>

          {/* Barcode & Brand */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1 flex items-center gap-1 text-xs">
                <Barcode className="w-3.5 h-3.5 text-slate-400" />
                <span>Shtrix-kod</span>
              </label>
              <input
                type="text"
                inputMode="text"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                onFocus={handleInputFocus}
                placeholder="478000000000"
                autoComplete="off"
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono font-bold text-slate-900 dark:text-white text-base sm:text-xs focus:ring-2 focus:ring-red-500 focus:border-red-500 outline-hidden transition-all shadow-xs"
              />
            </div>
            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1 text-xs">
                Brend / Ishlab chiqaruvchi
              </label>
              <input
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                onFocus={handleInputFocus}
                placeholder="Masalan: Coca-Cola, Nestle"
                autoComplete="off"
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-medium text-slate-900 dark:text-white text-base sm:text-xs focus:ring-2 focus:ring-red-500 focus:border-red-500 outline-hidden transition-all shadow-xs"
              />
            </div>
          </div>

          {/* Category & Volume/Weight */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1 flex items-center gap-1 text-xs">
                <Tag className="w-3.5 h-3.5 text-slate-400" />
                <span>Kategoriya</span>
              </label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                onFocus={handleInputFocus}
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-bold text-slate-900 dark:text-white text-base sm:text-xs focus:ring-2 focus:ring-red-500 focus:border-red-500 outline-hidden cursor-pointer shadow-xs"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name_uz}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1 text-xs">
                Hajm / Og‘irlik
              </label>
              <input
                type="text"
                value={volumeOrWeight}
                onChange={(e) => setVolumeOrWeight(e.target.value)}
                onFocus={handleInputFocus}
                placeholder="0.5 L, 1 kg, 400 gr"
                autoComplete="off"
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-medium text-slate-900 dark:text-white text-base sm:text-xs focus:ring-2 focus:ring-red-500 focus:border-red-500 outline-hidden transition-all shadow-xs"
              />
            </div>
          </div>

          {/* Pricing: Purchase & Sale */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700">
            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1 flex items-center gap-1 text-xs">
                <DollarSign className="w-3.5 h-3.5 text-blue-500" />
                <span>Xarid narxi (so‘m)</span>
              </label>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="100"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value ? Number(e.target.value) : '')}
                onFocus={handleInputFocus}
                placeholder="Masalan: 7000"
                className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl font-bold text-blue-600 dark:text-blue-400 text-base sm:text-xs focus:ring-2 focus:ring-red-500 focus:border-red-500 outline-hidden transition-all shadow-xs"
              />
            </div>
            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1 flex items-center gap-1 text-xs">
                <DollarSign className="w-3.5 h-3.5 text-emerald-500" />
                <span>Sotuv narxi (so‘m)</span>
              </label>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="100"
                value={salePrice}
                onChange={(e) => setSalePrice(e.target.value ? Number(e.target.value) : '')}
                onFocus={handleInputFocus}
                placeholder="Masalan: 9000"
                className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl font-bold text-emerald-600 dark:text-emerald-400 text-base sm:text-xs focus:ring-2 focus:ring-red-500 focus:border-red-500 outline-hidden transition-all shadow-xs"
              />
            </div>
          </div>

          {/* Unit & Packaging conversions */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-3.5 bg-amber-50/50 dark:bg-amber-950/20 rounded-xl border border-amber-200 dark:border-amber-900/40">
            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1 text-xs">
                Asosiy birlik
              </label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                onFocus={handleInputFocus}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl font-bold text-slate-900 dark:text-white text-base sm:text-xs outline-hidden shadow-xs cursor-pointer"
              >
                <option value="dona">Dona</option>
                <option value="kg">Kg</option>
                <option value="litr">Litr</option>
                <option value="gramm">Gramm</option>
                <option value="metr">Metr</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1 text-xs">
                Qadoq turi
              </label>
              <select
                value={packageType}
                onChange={(e) => setPackageType(e.target.value)}
                onFocus={handleInputFocus}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl font-bold text-slate-900 dark:text-white text-base sm:text-xs outline-hidden shadow-xs cursor-pointer"
              >
                <option value="blok">Blok</option>
                <option value="karobka">Karobka</option>
                <option value="pachka">Pachka</option>
                <option value="qop">Qop</option>
                <option value="kanistr">Kanistr</option>
                <option value="dona">Dona</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1 text-xs">
                1 qadoqda nechta
              </label>
              <input
                type="number"
                inputMode="numeric"
                pattern="[0-9]*"
                min="1"
                value={unitsPerPackage}
                onChange={(e) => setUnitsPerPackage(Math.max(1, Number(e.target.value) || 1))}
                onFocus={handleInputFocus}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl font-black text-slate-900 dark:text-white text-base sm:text-xs outline-hidden shadow-xs text-center"
              />
            </div>
          </div>

          <div className="text-[11px] text-slate-500 italic bg-slate-50 dark:bg-slate-800/40 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700">
            * Eslatma: Mahsulot katalogga kiritiladi va kirim jadvaliga qo‘shiladi. Tovar kirimi rasmiylashtirilganda ombor zaxirasiga kirim qilinadi.
          </div>

          {/* Footer Buttons */}
          <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 font-bold cursor-pointer transition-all active:scale-95"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={isLoading}
              className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold flex items-center gap-1.5 shadow-md cursor-pointer disabled:opacity-50 transition-all active:scale-95"
            >
              <Save className="w-4 h-4" />
              <span>{isLoading ? 'Saqlanmoqda...' : 'Yaratish va qo‘shish'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
