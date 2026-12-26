import React, { useState } from 'react';
import {
  Package,
  Layers,
  Box,
  Truck,
  Archive,
  Plus,
  Trash2,
  Edit2,
  Check,
  X,
  Sparkles,
  Barcode,
  DollarSign,
  ArrowRight,
} from 'lucide-react';
import { Product, ProductPackaging } from '../../types';
import { warehouseService } from '../../services/warehouseService';

interface FlexiblePackagingModalProps {
  product: Product;
  onSave: (packagings: ProductPackaging[]) => void;
  onClose: () => void;
}

export const FlexiblePackagingModal: React.FC<FlexiblePackagingModalProps> = ({
  product,
  onSave,
  onClose,
}) => {
  const [packagings, setPackagings] = useState<ProductPackaging[]>(() =>
    warehouseService.getDefaultPackagingsForProduct(product)
  );

  const [isAddingCustom, setIsAddingCustom] = useState(false);
  const [newPkgName, setNewPkgName] = useState('');
  const [newPkgUnits, setNewPkgUnits] = useState<number>(12);
  const [newPkgBaseUnit, setNewPkgBaseUnit] = useState<string>(product.unit || 'dona');
  const [newPkgSellingPrice, setNewPkgSellingPrice] = useState<number>(0);
  const [newPkgCostPrice, setNewPkgCostPrice] = useState<number>(0);
  const [newPkgBarcode, setNewPkgBarcode] = useState('');

  const baseUnit = product.unit || 'dona';
  const basePrice = product.price || 0;

  const handleAddNewPackaging = () => {
    if (!newPkgName.trim() || newPkgUnits <= 0) return;

    const calculatedSelling = newPkgSellingPrice > 0 ? newPkgSellingPrice : Math.round(basePrice * newPkgUnits * 0.96);
    const calculatedCost = newPkgCostPrice > 0 ? newPkgCostPrice : Math.round((product.cost_price || product.costPrice || basePrice * 0.75) * newPkgUnits);

    const newPkg: ProductPackaging = {
      id: `pkg-${Date.now()}`,
      productId: product.id,
      name: newPkgName.trim(),
      baseUnit: newPkgBaseUnit,
      unitsPerPackage: Number(newPkgUnits),
      conversionFactor: Number(newPkgUnits),
      sellingPrice: calculatedSelling,
      costPrice: calculatedCost,
      barcode: newPkgBarcode.trim() || undefined,
      isBase: false,
      icon: newPkgUnits > 100 ? 'truck' : newPkgUnits > 30 ? 'layers' : 'box',
    };

    setPackagings((prev) => [...prev, newPkg]);
    setIsAddingCustom(false);
    setNewPkgName('');
    setNewPkgUnits(12);
    setNewPkgSellingPrice(0);
    setNewPkgCostPrice(0);
    setNewPkgBarcode('');
  };

  const handleDelete = (id: string) => {
    setPackagings((prev) => prev.filter((p) => p.id !== id));
  };

  const getIcon = (iconName?: string) => {
    switch (iconName) {
      case 'box':
        return <Box className="w-5 h-5 text-amber-600" />;
      case 'layers':
        return <Layers className="w-5 h-5 text-indigo-600" />;
      case 'truck':
        return <Truck className="w-5 h-5 text-blue-600" />;
      case 'archive':
        return <Archive className="w-5 h-5 text-stone-600" />;
      default:
        return <Package className="w-5 h-5 text-red-600" />;
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in">
      <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-lg w-full shadow-2xl border border-stone-200 dark:border-stone-800 overflow-hidden flex flex-col my-auto max-h-[92vh]">
        {/* Header matching Screenshot 5 */}
        <div className="px-5 py-3.5 bg-red-600 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Layers className="w-5 h-5" />
            <div>
              <h2 className="font-extrabold text-sm sm:text-base tracking-tight">Qadoqlash turlari</h2>
              <p className="text-[11px] text-red-100 font-medium">Moslashuvchan konversiya</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-white/20 transition-colors"
          >
            <X className="w-5 h-5 text-white" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
          {/* Product Summary banner */}
          <div className="flex items-center justify-between p-3 bg-stone-50 dark:bg-stone-800/80 rounded-2xl border border-stone-200 dark:border-stone-700">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={product.image || 'https://images.unsplash.com/photo-1582293041079-7814c2f12063?w=200'}
                alt=""
                className="w-10 h-10 rounded-xl object-contain bg-white p-0.5 shrink-0"
              />
              <div className="min-w-0">
                <div className="text-xs font-bold text-stone-900 dark:text-stone-100 truncate">
                  {product.name_uz || product.nameUz}
                </div>
                <div className="text-[11px] text-stone-400">
                  Asosiy birlik: <strong className="text-red-600 font-bold">{baseUnit}</strong> • {basePrice.toLocaleString()} so‘m
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsAddingCustom(true)}
              className="py-1.5 px-3 bg-red-50 hover:bg-red-100 text-red-600 dark:bg-red-950/40 dark:text-red-300 rounded-xl font-bold text-xs flex items-center gap-1 border border-red-200 dark:border-red-900 transition-colors cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Yangi qadoq turi</span>
            </button>
          </div>

          {/* Add custom packaging form */}
          {isAddingCustom && (
            <div className="p-4 bg-amber-50/70 dark:bg-amber-950/30 rounded-2xl border-2 border-amber-300 dark:border-amber-800 space-y-3 animate-fade-in">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-amber-900 dark:text-amber-200">
                  + Yangi qadoqlash qo‘shish
                </span>
                <button
                  type="button"
                  onClick={() => setIsAddingCustom(false)}
                  className="text-stone-400 hover:text-stone-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <label className="text-[10px] font-bold text-stone-500 block mb-1">Nomi</label>
                  <input
                    type="text"
                    value={newPkgName}
                    onChange={(e) => setNewPkgName(e.target.value)}
                    placeholder="Masalan: Mini Blok"
                    className="w-full h-9 px-3 bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl font-semibold"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-stone-500 block mb-1">
                    Ichidagi miqdor ({baseUnit})
                  </label>
                  <input
                    type="number"
                    value={newPkgUnits}
                    onChange={(e) => setNewPkgUnits(Number(e.target.value))}
                    min={1}
                    className="w-full h-9 px-3 bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl font-bold text-red-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <label className="text-[10px] font-bold text-stone-500 block mb-1">
                    Sotish narxi (so‘m)
                  </label>
                  <input
                    type="number"
                    value={newPkgSellingPrice || ''}
                    onChange={(e) => setNewPkgSellingPrice(Number(e.target.value))}
                    placeholder={`~${(basePrice * newPkgUnits * 0.96).toLocaleString()}`}
                    className="w-full h-9 px-3 bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl font-semibold"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-stone-500 block mb-1">
                    Maxsus shtrix-kod (ixtiyoriy)
                  </label>
                  <input
                    type="text"
                    value={newPkgBarcode}
                    onChange={(e) => setNewPkgBarcode(e.target.value)}
                    placeholder="47800..."
                    className="w-full h-9 px-3 bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl font-mono text-[11px]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setIsAddingCustom(false)}
                  className="px-3 py-1.5 bg-stone-200 dark:bg-stone-700 rounded-xl text-xs font-bold"
                >
                  Bekor qilish
                </button>
                <button
                  type="button"
                  onClick={handleAddNewPackaging}
                  className="px-4 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-extrabold shadow-sm"
                >
                  Qo‘shish
                </button>
              </div>
            </div>
          )}

          {/* List of Packagings matching Screenshot 5 */}
          <div className="space-y-2">
            {packagings.map((pkg) => (
              <div
                key={pkg.id}
                className="p-3 bg-stone-50 dark:bg-stone-800/60 rounded-2xl border border-stone-200/90 dark:border-stone-750 flex items-center justify-between gap-3 hover:border-stone-300 transition-all"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-white dark:bg-stone-700 flex items-center justify-center shadow-2xs shrink-0">
                    {getIcon(pkg.icon)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-extrabold text-stone-900 dark:text-stone-100 truncate">
                        {pkg.name}
                      </span>
                      {pkg.isBase && (
                        <span className="px-1.5 py-0.5 rounded-md bg-stone-200 dark:bg-stone-700 text-[9px] font-bold text-stone-600 dark:text-stone-300">
                          asosiy
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-stone-500 font-medium">
                      1 {pkg.name.toLowerCase()} ={' '}
                      <strong className="text-red-600 font-extrabold">
                        {pkg.unitsPerPackage} {pkg.baseUnit || baseUnit}
                      </strong>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right">
                    <div className="text-xs font-black text-stone-900 dark:text-stone-100">
                      {pkg.sellingPrice?.toLocaleString()} so‘m
                    </div>
                    {pkg.costPrice && (
                      <div className="text-[10px] text-stone-400">
                        tannarx: {pkg.costPrice.toLocaleString()} so‘m
                      </div>
                    )}
                  </div>

                  {!pkg.isBase && (
                    <button
                      type="button"
                      onClick={() => handleDelete(pkg.id)}
                      className="p-1.5 rounded-lg text-stone-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Quick example summary */}
          <div className="p-3 bg-blue-50/60 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900/40 rounded-2xl text-xs text-blue-900 dark:text-blue-300 space-y-1">
            <div className="font-bold flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-blue-600 shrink-0" />
              <span>Avtomatik konversiya qoidasi:</span>
            </div>
            <p className="text-[11px] text-blue-800 dark:text-blue-400">
              Kirimda yoki kassada istalgan qadoq tanlanganda tizim ombor qoldig‘ini avtomatik
              ravishda asosiy birlikda hisoblaydi (masalan: 2 karobka × 48 = 96 dona).
            </p>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-4 bg-stone-50 dark:bg-stone-800/80 border-t border-stone-200 dark:border-stone-700 flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-3 bg-stone-200 dark:bg-stone-700 hover:bg-stone-300 text-stone-800 dark:text-stone-200 rounded-2xl font-bold text-xs transition-colors"
          >
            Yopish
          </button>
          <button
            type="button"
            onClick={() => {
              warehouseService.saveProductPackagings(product.id, packagings);
              onSave(packagings);
              onClose();
            }}
            className="flex-2 py-3 bg-red-600 hover:bg-red-700 active:scale-98 text-white rounded-2xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-lg shadow-red-600/30 transition-all cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>Qadoqlarni saqlash ({packagings.length})</span>
          </button>
        </div>
      </div>
    </div>
  );
};
