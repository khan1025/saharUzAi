import React, { useState, useRef } from 'react';
import {
  Package,
  Layers,
  Save,
  X,
  Sparkles,
  Barcode,
  Tag,
  ShieldCheck,
  AlertTriangle,
  Building2,
  Calendar,
  Image as ImageIcon,
  Camera,
  Upload,
  RefreshCw,
} from 'lucide-react';
import { Product, UnitType, StandardSaleUnit } from '../../types';
import { db } from '../../services/database';
import { smartScannerClientService } from '../../services/smartScannerClientService';
import { formatUnit } from '../../i18n/translations';

interface ProductMasterDrawerProps {
  product?: Product | null;
  initialBarcode?: string;
  initialName?: string;
  onSave: (product: Product) => void;
  onClose: () => void;
  showToast?: (msg: string, type?: 'success' | 'warning' | 'info') => void;
}

export const ProductMasterDrawer: React.FC<ProductMasterDrawerProps> = ({
  product,
  initialBarcode = '',
  initialName = '',
  onSave,
  onClose,
  showToast,
}) => {
  const [activeTab, setActiveTab] = useState<'asosiy' | 'tarkibi' | 'oziqaviy' | 'boshqa'>('asosiy');

  const [nameUz, setNameUz] = useState(product?.name_uz || product?.nameUz || initialName);
  const [nameRu, setNameRu] = useState(product?.name_ru || product?.nameRu || '');
  const [brand, setBrand] = useState(product?.brand || '');
  const [barcode, setBarcode] = useState(product?.barcode || initialBarcode);
  const [sku, setSku] = useState(product?.sku || `SKU-SHR-${Math.floor(100 + Math.random() * 900)}`);
  const [categoryId, setCategoryId] = useState(product?.category_id || product?.categoryId || 'cat-kundalik');
  
  // Universal 17 standard units & packaging metadata
  const [saleUnit, setSaleUnit] = useState<StandardSaleUnit>(
    (product?.sale_unit || product?.saleUnit || (product?.unit === 'kg' ? 'kilogram' : product?.unit === 'litr' ? 'liter' : product?.unit === 'gramm' ? 'gram' : 'piece')) as StandardSaleUnit
  );
  const [isWeighted, setIsWeighted] = useState<boolean>(
    Boolean(product?.is_weighted ?? product?.isWeighted ?? (product?.unit === 'kg'))
  );
  const [allowFractionalQuantity, setAllowFractionalQuantity] = useState<boolean>(
    Boolean(product?.allow_fractional_quantity ?? product?.allowFractionalQuantity ?? (product?.unit === 'kg'))
  );
  const [itemsPerPackage, setItemsPerPackage] = useState<number>(
    product?.items_per_package ?? product?.itemsPerPackage ?? 1
  );
  const [netWeight, setNetWeight] = useState<string>(
    product?.net_weight ? String(product.net_weight) : ''
  );
  const [netVolume, setNetVolume] = useState<string>(
    product?.net_volume ? String(product.net_volume) : ''
  );
  const [unit, setUnit] = useState<UnitType>(product?.unit || 'dona');
  const [weightVolume, setWeightVolume] = useState(
    product?.weight_volume_display || product?.weightVolumeDisplay || product?.weight_volume || product?.weightVolume || '100 g'
  );
  const [price, setPrice] = useState<number>(product?.price || 5000);
  const [costPrice, setCostPrice] = useState<number>(product?.cost_price || product?.costPrice || 3500);
  const [image, setImage] = useState(product?.image || 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=800&auto=format&fit=crop&q=90');
  const [originalImage, setOriginalImage] = useState<string | null>(null);
  const [isProcessingStudio, setIsProcessingStudio] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const [description, setDescription] = useState(product?.description_uz || product?.descriptionUz || '');

  const handleImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      setOriginalImage(dataUrl);
      setImage(dataUrl);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleMakeWhiteBackground = async () => {
    if (!image) return;
    setIsProcessingStudio(true);
    try {
      const res = await smartScannerClientService.processProductPhoto(image, product?.id || `prod-${Date.now()}`);
      if (res && res.webUrl) {
        setImage(res.webUrl);
        showToast?.('AI Oq fon (Studio) katalog rasmi tayyorlandi!', 'success');
      }
    } catch (err: any) {
      showToast?.(err.message || 'AI rasmni qayta ishlashda xatolik', 'warning');
    } finally {
      setIsProcessingStudio(false);
    }
  };

  // Ingredients & Allergens
  const [ingredients, setIngredients] = useState(product?.ingredients || '');
  const [allergens, setAllergens] = useState(product?.allergens || '');

  // Nutrition
  const [calories, setCalories] = useState<number>(product?.nutrition?.calories || 250);
  const [protein, setProtein] = useState<number>(product?.nutrition?.protein || 5);
  const [fat, setFat] = useState<number>(product?.nutrition?.fat || 10);
  const [carbs, setCarbs] = useState<number>(product?.nutrition?.carbs || 35);

  // Manufacturer & Country
  const [manufacturer, setManufacturer] = useState(product?.manufacturer || '');
  const [country, setCountry] = useState(product?.country_of_origin || 'O‘zbekiston');
  const [storageConditions, setStorageConditions] = useState(product?.storage_conditions || 'Quruq va salqin joyda');

  const categories = db.getCategories();

  const handleSave = () => {
    if (!nameUz.trim()) {
      showToast?.('Mahsulot nomini kiritish majburiy!', 'warning');
      return;
    }

    // Duplicate check on barcode
    if (barcode) {
      const existing = db.getProducts().find((p) => p.barcode === barcode.trim() && p.id !== product?.id);
      if (existing) {
        showToast?.('Bu shtrix-kod boshqa mahsulotda mavjud!', 'warning');
        return;
      }
    }

    const now = new Date().toISOString();
    const resolvedLegacyUnit: UnitType =
      saleUnit === 'kilogram' ? 'kg'
      : saleUnit === 'gram' ? 'gramm'
      : saleUnit === 'liter' ? 'litr'
      : saleUnit === 'milliliter' ? 'ml'
      : saleUnit === 'pack' ? 'pachka'
      : saleUnit === 'block' ? 'blok'
      : saleUnit === 'box' ? 'quti'
      : saleUnit === 'bottle' ? 'butilka'
      : saleUnit === 'can' ? 'banka'
      : saleUnit === 'bag' ? 'qop'
      : saleUnit === 'bundle' ? 'boglam'
      : saleUnit === 'dozen' ? 'onikitalik'
      : saleUnit === 'meter' ? 'metr'
      : saleUnit === 'centimeter' ? 'santimetr'
      : saleUnit === 'roll' ? 'rulon'
      : saleUnit === 'set' ? 'toplam'
      : 'dona';

    const productPayload: Product = {
      id: product?.id || `prod-${Date.now()}`,
      category_id: categoryId,
      name_uz: nameUz.trim(),
      name_ru: nameRu.trim() || nameUz.trim(),
      nameUz: nameUz.trim(),
      nameRu: nameRu.trim() || nameUz.trim(),
      description_uz: description,
      descriptionUz: description,
      image,
      images: [image],
      price: Number(price),
      cost_price: Number(costPrice),
      costPrice: Number(costPrice),
      barcode: barcode.trim(),
      sku: sku.trim(),
      unit: resolvedLegacyUnit,
      sale_unit: saleUnit,
      saleUnit: saleUnit,
      is_weighted: isWeighted,
      isWeighted: isWeighted,
      allow_fractional_quantity: allowFractionalQuantity,
      allowFractionalQuantity: allowFractionalQuantity,
      items_per_package: Number(itemsPerPackage) || 1,
      itemsPerPackage: Number(itemsPerPackage) || 1,
      net_weight: netWeight ? Number(netWeight) : undefined,
      net_volume: netVolume ? Number(netVolume) : undefined,
      weight_volume: weightVolume.trim(),
      weightVolume: weightVolume.trim(),
      weight_volume_display: weightVolume.trim(),
      weightVolumeDisplay: weightVolume.trim(),
      brand: brand.trim(),
      ingredients,
      allergens,
      nutrition: {
        calories: Number(calories),
        protein: Number(protein),
        fat: Number(fat),
        carbs: Number(carbs),
      },
      manufacturer,
      country_of_origin: country,
      storage_conditions: storageConditions,
      stock_quantity: product?.stock_quantity ?? product?.stockQuantity ?? 0,
      stockQuantity: product?.stock_quantity ?? product?.stockQuantity ?? 0,
      inStock: (product?.stock_quantity ?? product?.stockQuantity ?? 0) > 0,
      is_active: true,
      status: 'active',
      created_at: product?.created_at || now,
      updated_at: now,
    };

    if (product?.id) {
      db.updateProduct(product.id, productPayload);
    } else {
      db.insertProduct(productPayload);
    }

    showToast?.('Mahsulot Master Record muvaffaqiyatli saqlandi!', 'success');
    onSave(productPayload);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in">
      <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-lg w-full shadow-2xl border border-stone-200 dark:border-stone-800 overflow-hidden flex flex-col my-auto max-h-[92vh]">
        {/* Header matching Screenshot 4 */}
        <div className="px-5 py-3.5 bg-red-600 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Package className="w-5 h-5" />
            <div>
              <h2 className="font-extrabold text-sm sm:text-base tracking-tight">Mahsulot ma‘lumotlari</h2>
              <p className="text-[11px] text-red-100 font-medium">One Product — One Master Record</p>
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

        {/* Tabs matching Screenshot 4 */}
        <div className="px-4 pt-2 pb-1 bg-stone-100 dark:bg-stone-850 flex items-center gap-1.5 border-b border-stone-200 dark:border-stone-800">
          {(['asosiy', 'tarkibi', 'oziqaviy', 'boshqa'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`flex-1 py-1.5 rounded-xl text-xs font-bold capitalize transition-all cursor-pointer ${
                activeTab === tab
                  ? 'bg-white dark:bg-stone-700 text-red-600 dark:text-red-400 shadow-2xs'
                  : 'text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
              }`}
            >
              {tab === 'asosiy'
                ? 'Asosiy'
                : tab === 'tarkibi'
                ? 'Tarkibi'
                : tab === 'oziqaviy'
                ? 'Oziqaviy'
                : 'Boshqa'}
            </button>
          ))}
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-3.5">
          {activeTab === 'asosiy' && (
            <div className="space-y-3 animate-fade-in text-xs">
              {/* Product Photo & AI White Background Studio */}
              <div className="p-3 bg-stone-50 dark:bg-stone-800 rounded-2xl border border-stone-200 dark:border-stone-700 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-stone-700 dark:text-stone-300">
                    Mahsulot Rasmi (Product Master)
                  </span>
                  {image && (
                    <button
                      type="button"
                      onClick={handleMakeWhiteBackground}
                      disabled={isProcessingStudio}
                      className="px-2.5 py-1 rounded-xl bg-linear-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold text-[10px] flex items-center gap-1 shadow-xs transition-all cursor-pointer disabled:opacity-50"
                    >
                      {isProcessingStudio ? (
                        <>
                          <RefreshCw className="w-3 h-3 animate-spin" />
                          <span>Oq fonga o‘tkazilmoqda...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3 h-3 text-amber-300" />
                          <span>AI Oq fon (Studio)</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <div className="w-20 h-20 rounded-2xl border border-stone-200 dark:border-stone-700 bg-white p-1 flex items-center justify-center shrink-0 overflow-hidden relative group">
                    {image ? (
                      <img src={image} alt="" className="w-full h-full object-contain" />
                    ) : (
                      <ImageIcon className="w-8 h-8 text-stone-300" />
                    )}
                  </div>

                  <div className="flex-1 space-y-1.5">
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => cameraInputRef.current?.click()}
                        className="flex-1 py-2 px-2.5 bg-white dark:bg-stone-700 hover:bg-stone-100 border border-stone-200 dark:border-stone-600 rounded-xl font-bold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer text-stone-800 dark:text-stone-200"
                      >
                        <Camera className="w-3.5 h-3.5 text-red-600" />
                        <span>Kamera</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="flex-1 py-2 px-2.5 bg-white dark:bg-stone-700 hover:bg-stone-100 border border-stone-200 dark:border-stone-600 rounded-xl font-bold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer text-stone-800 dark:text-stone-200"
                      >
                        <Upload className="w-3.5 h-3.5 text-blue-600" />
                        <span>Fayl</span>
                      </button>
                    </div>
                    <p className="text-[10px] text-stone-400">
                      Rasm oling va "AI Oq fon" orqali toza katalog holatiga keltiring.
                    </p>
                  </div>
                </div>

                {/* Hidden image inputs */}
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleImageFile}
                  className="hidden"
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleImageFile}
                  className="hidden"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-stone-700 dark:text-stone-300 block mb-1">
                  Nomi (O‘zbekcha) <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={nameUz}
                  onChange={(e) => setNameUz(e.target.value)}
                  placeholder="Masalan: Snickers 50g"
                  className="w-full h-11 px-3 bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-2xl text-xs font-bold"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-bold text-stone-700 dark:text-stone-300 block mb-1">
                    Brend
                  </label>
                  <input
                    type="text"
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    placeholder="Masalan: Mars"
                    className="w-full h-10 px-3 bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl font-semibold"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-stone-700 dark:text-stone-300 block mb-1">
                    Kategoriya
                  </label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full h-10 px-3 bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl font-semibold"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name_uz || c.nameUz}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-bold text-stone-700 dark:text-stone-300 block mb-1">
                    Shtrix-kod (EAN-13)
                  </label>
                  <input
                    type="text"
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    placeholder="47800..."
                    className="w-full h-10 px-3 bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl font-mono text-red-600 font-bold"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-stone-700 dark:text-stone-300 block mb-1">
                    SKU
                  </label>
                  <input
                    type="text"
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    className="w-full h-10 px-3 bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl font-mono font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-bold text-stone-700 dark:text-stone-300 block mb-1">
                    Sotish narxi (so‘m)
                  </label>
                  <input
                    type="number"
                    value={price}
                    onChange={(e) => setPrice(Number(e.target.value))}
                    className="w-full h-10 px-3 bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl font-black text-red-600"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-stone-700 dark:text-stone-300 block mb-1">
                    Tannarx (cost price)
                  </label>
                  <input
                    type="number"
                    value={costPrice}
                    onChange={(e) => setCostPrice(Number(e.target.value))}
                    className="w-full h-10 px-3 bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl font-bold"
                  />
                </div>
              </div>

              {/* O‘lchov birligi & Qadoqlash boshqaruvi */}
              <div className="p-3 bg-stone-100/80 dark:bg-stone-800/60 rounded-2xl border border-stone-200 dark:border-stone-700/60 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-black text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-red-600" />
                    <span>Sotish birligi & Qadoq sozlamasi</span>
                  </label>
                  <span className="text-[10px] font-bold text-stone-400">17 ta standart birlik</span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-bold text-stone-600 dark:text-stone-400 block mb-1">
                      Sotuv birligi (Sale Unit)
                    </label>
                    <select
                      value={saleUnit}
                      onChange={(e) => {
                        const nextUnit = e.target.value as StandardSaleUnit;
                        setSaleUnit(nextUnit);
                        if (nextUnit === 'kilogram' || nextUnit === 'gram') {
                          setIsWeighted(true);
                          setAllowFractionalQuantity(true);
                        } else {
                          setIsWeighted(false);
                          setAllowFractionalQuantity(false);
                        }
                      }}
                      className="w-full h-10 px-2.5 bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 rounded-xl font-bold text-xs"
                    >
                      <option value="piece">Dona (piece)</option>
                      <option value="kilogram">Kilogramm (kg)</option>
                      <option value="gram">Gramm (g)</option>
                      <option value="liter">Litr (L)</option>
                      <option value="milliliter">Millilitr (ml)</option>
                      <option value="pack">Pachka (pack)</option>
                      <option value="block">Blok (block)</option>
                      <option value="box">Quti / Karobka (box)</option>
                      <option value="bottle">Butilka (bottle)</option>
                      <option value="can">Banka (can)</option>
                      <option value="bag">Qop / Paket (bag)</option>
                      <option value="bundle">Bog‘lam (bundle)</option>
                      <option value="dozen">O‘n ikkitalik (dozen)</option>
                      <option value="meter">Metr (meter)</option>
                      <option value="centimeter">Santimetr (cm)</option>
                      <option value="roll">Rulon (roll)</option>
                      <option value="set">To‘plam (set)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-stone-600 dark:text-stone-400 block mb-1">
                      Hajmi / Og‘irligi ko‘rinishi
                    </label>
                    <input
                      type="text"
                      value={weightVolume}
                      onChange={(e) => setWeightVolume(e.target.value)}
                      placeholder="Masalan: 1.5 L, 90 g"
                      className="w-full h-10 px-2.5 bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 rounded-xl font-bold text-xs"
                    />
                  </div>
                </div>

                {/* Weighted produce / fractional switches */}
                <div className="pt-1 border-t border-stone-200 dark:border-stone-700/60 flex flex-col gap-1.5">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={isWeighted}
                      onChange={(e) => {
                        const chk = e.target.checked;
                        setIsWeighted(chk);
                        if (chk) {
                          setSaleUnit('kilogram');
                          setAllowFractionalQuantity(true);
                        }
                      }}
                      className="w-4 h-4 rounded text-red-600 accent-red-600 cursor-pointer"
                    />
                    <span className="text-xs font-bold text-stone-700 dark:text-stone-300">
                      ⚖️ Tarozili mahsulot (Vazn bo‘yicha kg da o‘lchanadi)
                    </span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={allowFractionalQuantity}
                      onChange={(e) => setAllowFractionalQuantity(e.target.checked)}
                      className="w-4 h-4 rounded text-red-600 accent-red-600 cursor-pointer"
                    />
                    <span className="text-xs font-semibold text-stone-600 dark:text-stone-400">
                      🔢 Kasrli xarid (0.5 kg, 1.5 kg, 2.5 kg tanlashga ruxsat)
                    </span>
                  </label>
                </div>

                {/* Packaging details (Net weight, Net volume, items per package) */}
                <div className="grid grid-cols-3 gap-2 pt-1 border-t border-stone-200 dark:border-stone-700/60">
                  <div>
                    <label className="text-[9px] font-bold text-stone-500 block mb-0.5">Netto vazn (g)</label>
                    <input
                      type="number"
                      value={netWeight}
                      onChange={(e) => setNetWeight(e.target.value)}
                      placeholder="90"
                      className="w-full h-8 px-2 bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 rounded-lg text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[9px] font-bold text-stone-500 block mb-0.5">Netto hajm (ml)</label>
                    <input
                      type="number"
                      value={netVolume}
                      onChange={(e) => setNetVolume(e.target.value)}
                      placeholder="1500"
                      className="w-full h-8 px-2 bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 rounded-lg text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[9px] font-bold text-stone-500 block mb-0.5">Qadoqdagi soni</label>
                    <input
                      type="number"
                      value={itemsPerPackage}
                      onChange={(e) => setItemsPerPackage(Number(e.target.value))}
                      placeholder="1"
                      className="w-full h-8 px-2 bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 rounded-lg text-xs font-bold"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-stone-700 dark:text-stone-300 block mb-1">
                  Tavsif (Description)
                </label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full h-16 p-2.5 bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl text-xs"
                />
              </div>
            </div>
          )}

          {activeTab === 'tarkibi' && (
            <div className="space-y-3 animate-fade-in text-xs">
              <div>
                <label className="text-[11px] font-bold text-stone-700 dark:text-stone-300 block mb-1">
                  Tarkibi (Ingredients)
                </label>
                <textarea
                  value={ingredients}
                  onChange={(e) => setIngredients(e.target.value)}
                  placeholder="Shakar, kakao moyi, yer yong‘oq..."
                  className="w-full h-24 p-3 bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-stone-700 dark:text-stone-300 block mb-1">
                  Allergenlar
                </label>
                <input
                  type="text"
                  value={allergens}
                  onChange={(e) => setAllergens(e.target.value)}
                  placeholder="Sut, soya, yong‘oq..."
                  className="w-full h-10 px-3 bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl font-semibold"
                />
              </div>
            </div>
          )}

          {activeTab === 'oziqaviy' && (
            <div className="space-y-3 animate-fade-in text-xs">
              <span className="font-bold text-stone-800 dark:text-stone-200 block">
                100 g mahsulot uchun oziqaviy qiymati:
              </span>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-stone-400 block mb-1">Kaloriya (kkal)</label>
                  <input
                    type="number"
                    value={calories}
                    onChange={(e) => setCalories(Number(e.target.value))}
                    className="w-full h-9 px-3 bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl font-bold"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-stone-400 block mb-1">Oqsillar (g)</label>
                  <input
                    type="number"
                    value={protein}
                    onChange={(e) => setProtein(Number(e.target.value))}
                    className="w-full h-9 px-3 bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl font-bold"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-stone-400 block mb-1">Yog‘lar (g)</label>
                  <input
                    type="number"
                    value={fat}
                    onChange={(e) => setFat(Number(e.target.value))}
                    className="w-full h-9 px-3 bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl font-bold"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-stone-400 block mb-1">Uglevodlar (g)</label>
                  <input
                    type="number"
                    value={carbs}
                    onChange={(e) => setCarbs(Number(e.target.value))}
                    className="w-full h-9 px-3 bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl font-bold"
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'boshqa' && (
            <div className="space-y-3 animate-fade-in text-xs">
              <div>
                <label className="text-[11px] font-bold text-stone-700 block mb-1">
                  Ishlab chiqaruvchi (Manufacturer)
                </label>
                <input
                  type="text"
                  value={manufacturer}
                  onChange={(e) => setManufacturer(e.target.value)}
                  placeholder="Mars Wrigley"
                  className="w-full h-10 px-3 bg-stone-50 dark:bg-stone-800 border border-stone-300 rounded-xl"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-stone-700 block mb-1">
                  Ishlab chiqarilgan mamlakat
                </label>
                <input
                  type="text"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full h-10 px-3 bg-stone-50 dark:bg-stone-800 border border-stone-300 rounded-xl"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-stone-700 block mb-1">
                  Saqlash sharoiti
                </label>
                <input
                  type="text"
                  value={storageConditions}
                  onChange={(e) => setStorageConditions(e.target.value)}
                  className="w-full h-10 px-3 bg-stone-50 dark:bg-stone-800 border border-stone-300 rounded-xl"
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-4 bg-stone-50 dark:bg-stone-800/80 border-t border-stone-200 dark:border-stone-700 flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-3 bg-stone-200 dark:bg-stone-700 hover:bg-stone-300 text-stone-800 dark:text-stone-200 rounded-2xl font-bold text-xs transition-colors"
          >
            Bekor qilish
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="flex-2 py-3 bg-red-600 hover:bg-red-700 active:scale-98 text-white rounded-2xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-red-600/30 transition-all cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>Master Record Saqlash</span>
          </button>
        </div>
      </div>
    </div>
  );
};
