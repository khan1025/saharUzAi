import React, { useState, useMemo } from 'react';
import {
  QrCode,
  Search,
  AlertTriangle,
  CheckCircle2,
  Printer,
  Copy,
  Plus,
  RefreshCw,
  ExternalLink,
  Edit2,
  Save,
  X,
  Scan,
  ShieldCheck,
  ShieldAlert,
  SlidersHorizontal,
  Package,
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { Product } from '../../../types';
import { PriceLabelPrintModal } from '../PriceLabelPrintModal';

export const AdminBarcodeSkuTab: React.FC = () => {
  const { products, updateProduct, formatMoney, showToast } = useApp();

  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'ALL' | 'MISSING' | 'DUPLICATES' | 'VALID'>('ALL');
  const [editingBarcodeId, setEditingBarcodeId] = useState<string | null>(null);
  const [editBarcodeValue, setEditBarcodeValue] = useState('');
  const [editSkuValue, setEditSkuValue] = useState('');
  const [testScanInput, setTestScanInput] = useState('');
  const [testScanResult, setTestScanResult] = useState<Product | null>(null);

  // Label print modal
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [selectedForPrint, setSelectedForPrint] = useState<Product[]>([]);

  // Calculate barcode statistics
  const stats = useMemo(() => {
    let total = products.length;
    let hasBarcode = 0;
    let missingBarcode = 0;
    const barcodeMap = new Map<string, number>();

    products.forEach((p) => {
      const b = (p.barcode || '').trim();
      if (b) {
        hasBarcode++;
        barcodeMap.set(b, (barcodeMap.get(b) || 0) + 1);
      } else {
        missingBarcode++;
      }
    });

    let duplicateCount = 0;
    barcodeMap.forEach((count) => {
      if (count > 1) duplicateCount += count;
    });

    return { total, hasBarcode, missingBarcode, duplicateCount, barcodeMap };
  }, [products]);

  // Filter products
  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q)) ||
        (p.sku && p.sku.toLowerCase().includes(q));

      if (!matchesSearch) return false;

      const b = (p.barcode || '').trim();
      if (filterMode === 'MISSING') {
        return !b;
      }
      if (filterMode === 'DUPLICATES') {
        return b && (stats.barcodeMap.get(b) || 0) > 1;
      }
      if (filterMode === 'VALID') {
        return b && (stats.barcodeMap.get(b) || 0) === 1;
      }
      return true;
    });
  }, [products, search, filterMode, stats.barcodeMap]);

  // Generate unique internal EAN-13 barcode (starts with 200 prefix for internal retail)
  const generateInternalBarcode = (productId: string) => {
    // 200 prefix + 9 random digits + check digit
    let attempts = 0;
    let newBarcode = '';
    while (attempts < 20) {
      const random9 = Math.floor(100000000 + Math.random() * 900000000).toString();
      const code12 = `200${random9}`;
      // calculate EAN-13 check digit
      let sum = 0;
      for (let i = 0; i < 12; i++) {
        const d = parseInt(code12[i], 10);
        sum += i % 2 === 0 ? d : d * 3;
      }
      const checkDigit = (10 - (sum % 10)) % 10;
      newBarcode = `${code12}${checkDigit}`;

      const exists = products.some((p) => p.barcode === newBarcode);
      if (!exists) break;
      attempts++;
    }

    const target = products.find((p) => p.id === productId);
    if (target) {
      updateProduct(target.id, {
        barcode: newBarcode,
        sku: target.sku || `SKU-${newBarcode.slice(-6)}`,
      });
      showToast(`${target.name} uchun yangi EAN-13 shtrixkod biriktirildi: ${newBarcode}`, 'success');
    }
  };

  // Test scanner simulator
  const handleTestScan = (e: React.FormEvent) => {
    e.preventDefault();
    const q = testScanInput.trim();
    if (!q) return;

    const found = products.find(
      (p) =>
        (p.barcode && p.barcode.trim() === q) ||
        (p.secondary_barcodes && p.secondary_barcodes.includes(q)) ||
        (p.sku && p.sku.trim().toLowerCase() === q.toLowerCase())
    );

    if (found) {
      setTestScanResult(found);
      showToast(`Skaner aniqladi: ${found.name}`, 'success');
    } else {
      setTestScanResult(null);
      showToast(`Ushbu shtrixkod bazada topilmadi: ${q}`, 'warning');
    }
  };

  const handleSaveInline = (p: Product) => {
    updateProduct(p.id, {
      barcode: editBarcodeValue.trim() || undefined,
      sku: editSkuValue.trim() || undefined,
    });
    setEditingBarcodeId(null);
    showToast('Shtrixkod va SKU muvaffaqiyatli saqlandi', 'success');
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* Top Banner & Header */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-indigo-500 to-blue-600 text-white flex items-center justify-center shadow-md">
              <QrCode className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight font-heading">
                  Barcode / SKU Boshqaruvi
                </h1>
                <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                  EAN-13 & Code128
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Do‘kon tovarlarining shtrixkodlari, SKU kodlari, generatsiya va narx yorliqlarini chop etish
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setSelectedForPrint(products);
              setPrintModalOpen(true);
            }}
            className="flex items-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold text-xs shadow-sm transition-all cursor-pointer"
          >
            <Printer className="w-4 h-4 text-emerald-400" />
            <span>Yorliqlar chop etish (Barchasi)</span>
          </button>
        </div>

        {/* 4 Live KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mt-6">
          <div
            onClick={() => setFilterMode('ALL')}
            className={`p-4 rounded-xl border transition-all cursor-pointer ${
              filterMode === 'ALL'
                ? 'bg-blue-50/60 border-blue-300 ring-2 ring-blue-500/20'
                : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Jami tovarlar</span>
              <Package className="w-4 h-4 text-slate-400" />
            </div>
            <div className="text-2xl font-black text-slate-900 mt-1">{stats.total}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Katalogdagi barcha tovarlar</div>
          </div>

          <div
            onClick={() => setFilterMode('VALID')}
            className={`p-4 rounded-xl border transition-all cursor-pointer ${
              filterMode === 'VALID'
                ? 'bg-emerald-50/60 border-emerald-300 ring-2 ring-emerald-500/20'
                : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-700">Shtrixkodli</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-black text-emerald-700 mt-1">{stats.hasBarcode}</div>
            <div className="text-[11px] text-emerald-600 mt-0.5">
              {stats.total > 0 ? `${Math.round((stats.hasBarcode / stats.total) * 100)}% to‘liq` : '0%'}
            </div>
          </div>

          <div
            onClick={() => setFilterMode('MISSING')}
            className={`p-4 rounded-xl border transition-all cursor-pointer ${
              filterMode === 'MISSING'
                ? 'bg-amber-50/70 border-amber-300 ring-2 ring-amber-500/20'
                : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-amber-700">Shtrixkodsiz</span>
              <AlertTriangle className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-2xl font-black text-amber-700 mt-1">{stats.missingBarcode}</div>
            <div className="text-[11px] text-amber-600 mt-0.5">Kassada skaner qilinmaydi</div>
          </div>

          <div
            onClick={() => setFilterMode('DUPLICATES')}
            className={`p-4 rounded-xl border transition-all cursor-pointer ${
              filterMode === 'DUPLICATES'
                ? 'bg-rose-50/70 border-rose-300 ring-2 ring-rose-500/20'
                : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-rose-700">Takroriy shtrixkod</span>
              <ShieldAlert className="w-4 h-4 text-rose-600" />
            </div>
            <div className="text-2xl font-black text-rose-700 mt-1">{stats.duplicateCount}</div>
            <div className="text-[11px] text-rose-600 mt-0.5">
              {stats.duplicateCount === 0 ? 'Ziddiyat yo‘q (Ideal)' : 'Birlashtirish zarur'}
            </div>
          </div>
        </div>

        {/* Live Scanner Testing Bar */}
        <div className="mt-5 pt-5 border-t border-slate-100">
          <form onSubmit={handleTestScan} className="flex flex-col sm:flex-row items-center gap-3">
            <div className="relative flex-1 w-full">
              <Scan className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={testScanInput}
                onChange={(e) => setTestScanInput(e.target.value)}
                placeholder="Fizik shtrixkod skaneri yoki klaviatura orqali tekshirish (masalan: 4780000000000)..."
                className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>
            <button
              type="submit"
              className="w-full sm:w-auto px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
            >
              <Scan className="w-4 h-4" />
              <span>Skanerni sinash</span>
            </button>
          </form>

          {testScanResult && (
            <div className="mt-3 p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between gap-3 text-xs text-emerald-800">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  <strong>Topildi:</strong> {testScanResult.name} — Narxi:{' '}
                  <strong>{formatMoney(testScanResult.price)}</strong> (Shtrixkod:{' '}
                  <code>{testScanResult.barcode}</code>)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setTestScanResult(null)}
                className="p-1 hover:bg-emerald-100 rounded text-emerald-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="relative w-full md:w-96">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nomi, shtrixkod yoki SKU orqali qidirish..."
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto w-full md:w-auto pb-1 md:pb-0">
          <button
            type="button"
            onClick={() => setFilterMode('ALL')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              filterMode === 'ALL'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Barchasi ({stats.total})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('MISSING')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              filterMode === 'MISSING'
                ? 'bg-amber-600 text-white'
                : 'bg-amber-50 text-amber-700 hover:bg-amber-100 border border-amber-200'
            }`}
          >
            Shtrixkodsiz ({stats.missingBarcode})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('DUPLICATES')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              filterMode === 'DUPLICATES'
                ? 'bg-rose-600 text-white'
                : 'bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200'
            }`}
          >
            Takroriylar ({stats.duplicateCount})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('VALID')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              filterMode === 'VALID'
                ? 'bg-emerald-600 text-white'
                : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200'
            }`}
          >
            To‘g‘ri ({stats.hasBarcode})
          </button>
        </div>
      </div>

      {/* Table of Barcodes & SKUs */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-slate-50/80 border-b border-slate-200/80 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="py-3.5 px-4">Tovar</th>
                <th className="py-3.5 px-4">Shtrixkod (Barcode)</th>
                <th className="py-3.5 px-4">SKU KODI</th>
                <th className="py-3.5 px-4">Narxi & Qoldiq</th>
                <th className="py-3.5 px-4">Holat</th>
                <th className="py-3.5 px-4 text-right">Amallar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    Mos keladigan tovarlar topilmadi
                  </td>
                </tr>
              ) : (
                filteredProducts.map((p) => {
                  const isEditing = editingBarcodeId === p.id;
                  const barcode = (p.barcode || '').trim();
                  const isDuplicate = barcode && (stats.barcodeMap.get(barcode) || 0) > 1;

                  return (
                    <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 shrink-0 overflow-hidden flex items-center justify-center">
                            {p.image ? (
                              <img src={p.image} alt={p.name} className="w-full h-full object-cover" />
                            ) : (
                              <Package className="w-5 h-5 text-slate-400" />
                            )}
                          </div>
                          <div>
                            <div className="font-bold text-slate-900 leading-tight">{p.name}</div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              ID: {p.id.slice(0, 8)}... | Birligi: {p.unit}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Barcode column */}
                      <td className="py-3 px-4">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editBarcodeValue}
                            onChange={(e) => setEditBarcodeValue(e.target.value)}
                            placeholder="Shtrixkod kiriting..."
                            className="w-40 px-2.5 py-1.5 bg-slate-50 border border-blue-500 rounded-lg text-xs font-mono focus:outline-none"
                          />
                        ) : barcode ? (
                          <div className="flex items-center gap-2">
                            <span
                              className={`font-mono text-xs px-2.5 py-1 rounded-md font-bold ${
                                isDuplicate
                                  ? 'bg-rose-100 text-rose-800 border border-rose-300'
                                  : 'bg-slate-100 text-slate-800 border border-slate-200'
                              }`}
                            >
                              {barcode}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(barcode);
                                showToast('Shtrixkod nusxalandi', 'info');
                              }}
                              className="p-1 text-slate-400 hover:text-slate-600 rounded transition-colors"
                              title="Nusxalash"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                              Mavjud emas
                            </span>
                            <button
                              type="button"
                              onClick={() => generateInternalBarcode(p.id)}
                              className="px-2 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-md text-[11px] font-bold flex items-center gap-1 border border-indigo-200 cursor-pointer"
                              title="Avtomatik EAN-13 generatsiya qilish"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>Generatsiya</span>
                            </button>
                          </div>
                        )}
                      </td>

                      {/* SKU column */}
                      <td className="py-3 px-4">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editSkuValue}
                            onChange={(e) => setEditSkuValue(e.target.value)}
                            placeholder="SKU kod..."
                            className="w-32 px-2.5 py-1.5 bg-slate-50 border border-blue-500 rounded-lg text-xs font-mono focus:outline-none"
                          />
                        ) : (
                          <span className="font-mono text-xs text-slate-600 bg-slate-50 px-2 py-1 rounded border border-slate-200">
                            {p.sku || `SKU-${p.id.slice(0, 6).toUpperCase()}`}
                          </span>
                        )}
                      </td>

                      {/* Price & Stock */}
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{formatMoney(p.price)}</div>
                        <div className="text-[11px] text-slate-500">Qoldiq: {p.stock ?? 0} {p.unit}</div>
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4">
                        {isDuplicate ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-full border border-rose-200">
                            <AlertTriangle className="w-3 h-3 text-rose-600" />
                            Takroriy
                          </span>
                        ) : barcode ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            Tayyor
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                            <AlertTriangle className="w-3 h-3 text-amber-600" />
                            Shtrixkodsiz
                          </span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {isEditing ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleSaveInline(p)}
                                className="p-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg cursor-pointer"
                                title="Saqlash"
                              >
                                <Save className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingBarcodeId(null)}
                                className="p-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg cursor-pointer"
                                title="Bekor qilish"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingBarcodeId(p.id);
                                  setEditBarcodeValue(p.barcode || '');
                                  setEditSkuValue(p.sku || '');
                                }}
                                className="p-1.5 hover:bg-slate-100 text-slate-600 hover:text-slate-900 rounded-lg transition-colors cursor-pointer"
                                title="Tahrirlash"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedForPrint([p]);
                                  setPrintModalOpen(true);
                                }}
                                className="p-1.5 hover:bg-blue-50 text-blue-600 rounded-lg transition-colors cursor-pointer"
                                title="Yorliq chop etish"
                              >
                                <Printer className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Label Print Modal */}
      {printModalOpen && (
        <PriceLabelPrintModal
          isOpen={printModalOpen}
          productsToPrint={selectedForPrint}
          onClose={() => setPrintModalOpen(false)}
          showToast={showToast}
        />
      )}
    </div>
  );
};
