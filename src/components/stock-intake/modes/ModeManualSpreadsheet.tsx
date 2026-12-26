import React, { useState, useMemo } from 'react';
import {
  FileSpreadsheet,
  Plus,
  Trash2,
  Copy,
  Search,
  Package,
  Layers,
  Sparkles,
  Clipboard,
  X,
  AlertCircle,
  Tag,
} from 'lucide-react';
import { InboundReceiptItem, Product } from '../../../types';
import { db } from '../../../services/database';
import { ClipboardPasteModal } from '../modals/ClipboardPasteModal';
import { InlineProductCreateModal } from '../modals/InlineProductCreateModal';
import { haptic } from '../../../utils/haptic';

interface ModeManualSpreadsheetProps {
  branch: string;
  supplierId?: string;
  items: InboundReceiptItem[];
  onAddItem: (item: InboundReceiptItem) => void;
  onUpdateItem: (index: number, updates: Partial<InboundReceiptItem>) => void;
  onRemoveItem: (index: number) => void;
  showToast: (msg: string, type?: 'success' | 'warning' | 'info' | 'error') => void;
}

export const ModeManualSpreadsheet: React.FC<ModeManualSpreadsheetProps> = ({
  branch,
  supplierId,
  items,
  onAddItem,
  onUpdateItem,
  onRemoveItem,
  showToast,
}) => {
  const [catalogDrawerOpen, setCatalogDrawerOpen] = useState(false);
  const [searchCatalogQuery, setSearchCatalogQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [clipboardModalOpen, setClipboardModalOpen] = useState(false);
  const [inlineCreateOpen, setInlineCreateOpen] = useState(false);

  // All products from DB
  const allProducts = useMemo(() => db.getProducts() || [], []);
  const allCategories = useMemo(() => db.getCategories() || [], []);

  // Filtered catalog products
  const filteredCatalog = useMemo(() => {
    let list = allProducts;
    if (selectedCategory !== 'all') {
      list = list.filter((p) => p.category_id === selectedCategory || p.categoryId === selectedCategory);
    }
    if (searchCatalogQuery.trim()) {
      const q = searchCatalogQuery.toLowerCase().trim();
      list = list.filter(
        (p) =>
          (p.name_uz && p.name_uz.toLowerCase().includes(q)) ||
          (p.name_ru && p.name_ru.toLowerCase().includes(q)) ||
          (p.barcode && p.barcode.includes(q)) ||
          (p.brand && p.brand.toLowerCase().includes(q))
      );
    }
    return list.slice(0, 50);
  }, [allProducts, selectedCategory, searchCatalogQuery]);

  const handleAddFromCatalog = (prod: Product) => {
    const cost = prod.cost_price || prod.costPrice || 0;
    const sale = prod.price || 0;
    const baseUnit = prod.base_unit || prod.unit || 'dona';
    const pkg = prod.units_per_package || 1;

    const newItem: InboundReceiptItem = {
      id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      productId: prod.id,
      productName: prod.name_uz || prod.nameUz || 'Mahsulot',
      barcode: prod.barcode,
      quantity: 1,
      unit: baseUnit,
      packageQuantity: 1,
      unitsPerPackage: pkg,
      unitType: prod.package_type || 'dona',
      costPrice: cost,
      salePrice: sale > 0 ? sale : undefined,
      totalPurchaseAmount: cost,
      status: 'MATCHED',
    };

    onAddItem(newItem);
    haptic.selection();
    showToast(`"${newItem.productName}" jadvalga qo‘shildi`, 'success');
  };

  const handleDuplicateRow = (index: number) => {
    const item = items[index];
    if (!item) return;
    const copy: InboundReceiptItem = {
      ...item,
      id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    onAddItem(copy);
    showToast('Qator nusxalandi', 'info');
  };

  const handleClipboardImport = (importedItems: InboundReceiptItem[]) => {
    importedItems.forEach((it) => onAddItem(it));
    showToast(`${importedItems.length} ta mahsulot Exceldan qo‘shildi`, 'success');
  };

  return (
    <div className="space-y-4">
      {/* Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCatalogDrawerOpen(true)}
            className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs cursor-pointer transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>Katalogdan tanlash</span>
          </button>

          <button
            type="button"
            onClick={() => setClipboardModalOpen(true)}
            className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Clipboard className="w-3.5 h-3.5 text-emerald-600" />
            <span>Excel / Sheets’dan qo‘yish</span>
          </button>

          <button
            type="button"
            onClick={() => setInlineCreateOpen(true)}
            className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Package className="w-3.5 h-3.5 text-blue-600" />
            <span>Yangi mahsulot</span>
          </button>
        </div>

        <div className="text-xs font-bold text-slate-500">
          Jami qatorlar: <span className="text-slate-900 dark:text-white font-black">{items.length} ta</span>
        </div>
      </div>

      {/* Spreadsheet Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        {items.length === 0 ? (
          <div className="p-12 text-center text-slate-400">
            <FileSpreadsheet className="w-12 h-12 mx-auto mb-3 text-slate-300 dark:text-slate-700 stroke-1" />
            <h4 className="font-bold text-sm text-slate-700 dark:text-slate-300">Jadval hozircha bo‘sh</h4>
            <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
              Mahsulot qo‘shish uchun yuqoridagi «Katalogdan tanlash» yoki «Exceldan qo‘yish» tugmasini bosing.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100/80 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  <th className="py-2.5 px-3 w-10 text-center">#</th>
                  <th className="py-2.5 px-3 min-w-[200px]">Mahsulot nomi</th>
                  <th className="py-2.5 px-3 w-32">Shtrix-kod</th>
                  <th className="py-2.5 px-3 w-24 text-center">Miqdor</th>
                  <th className="py-2.5 px-3 w-24 text-center">Birlik</th>
                  <th className="py-2.5 px-3 w-24 text-center">Qadoq (dona)</th>
                  <th className="py-2.5 px-3 w-28 text-center">Asosiy qoldiq</th>
                  <th className="py-2.5 px-3 w-32 text-right">Xarid narxi</th>
                  <th className="py-2.5 px-3 w-32 text-right">Sotuv narxi</th>
                  <th className="py-2.5 px-3 w-36 text-right">Jami summa</th>
                  <th className="py-2.5 px-3 w-20 text-center">Amal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {items.map((item, idx) => {
                  const lineCost = Number(item.costPrice) || 0;
                  const qty = Number(item.quantity) || 0;
                  const pkgQty = Number(item.packageQuantity) || qty;
                  const unitsPkg = Number(item.unitsPerPackage) || 1;
                  const totalUnits = unitsPkg > 1 ? Math.round(pkgQty * unitsPkg * 1000) / 1000 : qty;
                  const lineTotal = item.totalPurchaseAmount ?? Math.round(pkgQty * lineCost);

                  return (
                    <tr
                      key={item.id || idx}
                      className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-2 px-3 text-center text-slate-400 font-mono text-[11px]">
                        {idx + 1}
                      </td>

                      {/* Product Name */}
                      <td className="py-2 px-3 font-semibold text-slate-900 dark:text-white">
                        <input
                          type="text"
                          value={item.productName}
                          onChange={(e) => onUpdateItem(idx, { productName: e.target.value })}
                          className="w-full bg-transparent border-0 font-bold focus:ring-1 focus:ring-red-500 rounded px-1 -mx-1"
                        />
                      </td>

                      {/* Barcode */}
                      <td className="py-2 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                        <input
                          type="text"
                          value={item.barcode || ''}
                          onChange={(e) => onUpdateItem(idx, { barcode: e.target.value })}
                          placeholder="—"
                          className="w-full bg-transparent border-0 font-mono focus:ring-1 focus:ring-red-500 rounded px-1 -mx-1"
                        />
                      </td>

                      {/* Quantity */}
                      <td className="py-2 px-3 text-center">
                        <input
                          type="number"
                          min="0.01"
                          step="any"
                          value={item.packageQuantity ?? item.quantity}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value) || 0;
                            const newTotalUnits = (item.unitsPerPackage || 1) * val;
                            onUpdateItem(idx, {
                              packageQuantity: val,
                              quantity: newTotalUnits,
                              totalPurchaseAmount: Math.round(val * (item.costPrice || 0)),
                            });
                          }}
                          className="w-20 text-center font-black bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg py-1 px-1.5 focus:ring-1 focus:ring-red-500 outline-hidden"
                        />
                      </td>

                      {/* Unit */}
                      <td className="py-2 px-3 text-center">
                        <select
                          value={item.unitType || item.unit || 'dona'}
                          onChange={(e) => onUpdateItem(idx, { unitType: e.target.value })}
                          className="bg-transparent border-0 font-bold text-[11px] cursor-pointer"
                        >
                          <option value="dona">Dona</option>
                          <option value="blok">Blok</option>
                          <option value="karobka">Karobka</option>
                          <option value="pachka">Pachka</option>
                          <option value="qop">Qop</option>
                          <option value="kg">Kg</option>
                          <option value="litr">Litr</option>
                        </select>
                      </td>

                      {/* Package Units Conversion */}
                      <td className="py-2 px-3 text-center">
                        <input
                          type="number"
                          min="1"
                          value={item.unitsPerPackage || 1}
                          onChange={(e) => {
                            const mult = Math.max(1, Number(e.target.value) || 1);
                            const pQty = item.packageQuantity ?? item.quantity;
                            onUpdateItem(idx, {
                              unitsPerPackage: mult,
                              quantity: Math.round(pQty * mult * 1000) / 1000,
                            });
                          }}
                          className="w-16 text-center font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg py-1 px-1 focus:ring-1 focus:ring-red-500 outline-hidden"
                        />
                      </td>

                      {/* Calculated Total Units */}
                      <td className="py-2 px-3 text-center font-mono font-bold text-slate-700 dark:text-slate-300">
                        {totalUnits} {item.unit || 'dona'}
                      </td>

                      {/* Purchase Price */}
                      <td className="py-2 px-3 text-right">
                        <input
                          type="number"
                          min="0"
                          value={item.costPrice || ''}
                          onChange={(e) => {
                            const c = Number(e.target.value) || 0;
                            const pQty = item.packageQuantity ?? item.quantity;
                            onUpdateItem(idx, {
                              costPrice: c,
                              totalPurchaseAmount: Math.round(pQty * c),
                            });
                          }}
                          className="w-28 text-right font-bold text-blue-600 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg py-1 px-1.5 focus:ring-1 focus:ring-red-500 outline-hidden"
                        />
                      </td>

                      {/* Sale Price */}
                      <td className="py-2 px-3 text-right">
                        <input
                          type="number"
                          min="0"
                          value={item.salePrice || ''}
                          onChange={(e) => onUpdateItem(idx, { salePrice: Number(e.target.value) || 0 })}
                          placeholder="—"
                          className="w-28 text-right font-bold text-emerald-600 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg py-1 px-1.5 focus:ring-1 focus:ring-red-500 outline-hidden"
                        />
                      </td>

                      {/* Line Total */}
                      <td className="py-2 px-3 text-right font-black text-slate-900 dark:text-white">
                        {lineTotal.toLocaleString()} so‘m
                      </td>

                      {/* Actions */}
                      <td className="py-2 px-3 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDuplicateRow(idx)}
                            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer rounded"
                            title="Nusxalash"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveItem(idx)}
                            className="p-1 text-red-500 hover:text-red-700 cursor-pointer rounded"
                            title="O‘chirish"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Catalog Selector Drawer */}
      {catalogDrawerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-end bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 w-full max-w-md h-full shadow-2xl border-l border-slate-200 dark:border-slate-800 flex flex-col">
            <div className="p-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Package className="w-5 h-5 text-red-500" />
                <h3 className="font-bold text-sm">Katalogdan Tanlash</h3>
              </div>
              <button
                type="button"
                onClick={() => setCatalogDrawerOpen(false)}
                className="text-slate-400 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Filter Search */}
            <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2">
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchCatalogQuery}
                  onChange={(e) => setSearchCatalogQuery(e.target.value)}
                  placeholder="Nomi yoki shtrix-kodi..."
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs outline-hidden"
                  autoFocus
                />
              </div>
              <div className="flex gap-1.5 overflow-x-auto pb-1 text-[11px]">
                <button
                  type="button"
                  onClick={() => setSelectedCategory('all')}
                  className={`px-2.5 py-1 rounded-lg font-bold shrink-0 cursor-pointer ${
                    selectedCategory === 'all'
                      ? 'bg-red-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600'
                  }`}
                >
                  Barchasi
                </button>
                {allCategories.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedCategory(c.id)}
                    className={`px-2.5 py-1 rounded-lg font-bold shrink-0 cursor-pointer ${
                      selectedCategory === c.id
                        ? 'bg-red-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600'
                    }`}
                  >
                    {c.name_uz || c.nameUz}
                  </button>
                ))}
              </div>
            </div>

            {/* List */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 p-2">
              {filteredCatalog.map((p) => (
                <div
                  key={p.id}
                  onClick={() => handleAddFromCatalog(p)}
                  className="p-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer flex items-center justify-between transition-colors"
                >
                  <div className="min-w-0 flex-1 pr-2">
                    <div className="font-bold text-xs text-slate-900 dark:text-white truncate">
                      {p.name_uz || p.nameUz}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono">
                      {p.barcode || 'Shtrix-kodsiz'} • Sotuv: {Number(p.price).toLocaleString()} so‘m
                    </div>
                  </div>
                  <button
                    type="button"
                    className="p-2 rounded-lg bg-red-50 text-red-600 hover:bg-red-600 hover:text-white transition-colors cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Clipboard Modal */}
      <ClipboardPasteModal
        isOpen={clipboardModalOpen}
        onImport={handleClipboardImport}
        onClose={() => setClipboardModalOpen(false)}
      />

      {/* Inline Create Modal */}
      <InlineProductCreateModal
        isOpen={inlineCreateOpen}
        supplierId={supplierId}
        onCreated={(prod) => {
          handleAddFromCatalog(prod);
        }}
        onClose={() => setInlineCreateOpen(false)}
      />
    </div>
  );
};
