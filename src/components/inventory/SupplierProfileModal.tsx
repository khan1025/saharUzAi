import React, { useState, useEffect } from 'react';
import {
  X,
  Building2,
  Phone,
  Calendar,
  Package,
  FileText,
  TrendingUp,
  UserCheck,
  Plus,
  Trash2,
  Edit2,
  Check,
  Search,
  ExternalLink,
  Clock,
  MapPin,
  FileCheck,
  AlertTriangle,
  Archive,
} from 'lucide-react';
import { Supplier, SupplierAgent, SupplierSupervisor, Product, InboundReceipt } from '../../types';
import { quickAccessService } from '../../services/quickAccessService';
import { db } from '../../services/database';

interface SupplierProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  supplier: Supplier | null;
  onSupplierUpdated: (updated: Supplier) => void;
  onProductLinked?: () => void;
}

type TabKey =
  | 'overview'
  | 'catalog'
  | 'agents'
  | 'supervisor'
  | 'schedule'
  | 'receipts'
  | 'price_history';

const WEEK_DAYS = [
  'Dushanba',
  'Seshanba',
  'Chorshanba',
  'Payshanba',
  'Juma',
  'Shanba',
  'Yakshanba',
];

export const SupplierProfileModal: React.FC<SupplierProfileModalProps> = ({
  isOpen,
  onClose,
  supplier,
  onSupplierUpdated,
  onProductLinked,
}) => {
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [currentSupplier, setCurrentSupplier] = useState<Supplier | null>(supplier);
  const [loading, setLoading] = useState(false);

  // Catalog tab state
  const [catalogProducts, setCatalogProducts] = useState<Product[]>([]);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [isLinkingOpen, setIsLinkingOpen] = useState(false);
  const [linkMode, setLinkMode] = useState<'existing' | 'new'>('existing');
  const [allMasterProducts, setAllMasterProducts] = useState<Product[]>([]);
  const [selectedProductId, setSelectedProductId] = useState('');
  const [agreedCost, setAgreedCost] = useState('');
  const [supplierSku, setSupplierSku] = useState('');
  const [unitsPerPackage, setUnitsPerPackage] = useState('1');
  const [packagingType, setPackagingType] = useState('dona');
  const [newProductName, setNewProductName] = useState('');
  const [newProductPrice, setNewProductPrice] = useState('');
  const [newProductBarcode, setNewProductBarcode] = useState('');

  // Agents tab state
  const [isAgentModalOpen, setIsAgentModalOpen] = useState(false);
  const [editingAgent, setEditingAgent] = useState<Partial<SupplierAgent> | null>(null);

  // Supervisor state
  const [supervisorName, setSupervisorName] = useState('');
  const [supervisorPhone, setSupervisorPhone] = useState('');
  const [supervisorEmail, setSupervisorEmail] = useState('');

  // Overview edit state
  const [editBrand, setEditBrand] = useState('');
  const [editLegalName, setEditLegalName] = useState('');
  const [editInn, setEditInn] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editSecondaryPhone, setEditSecondaryPhone] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editRegion, setEditRegion] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [isSavingOverview, setIsSavingOverview] = useState(false);

  // Receipts tab state
  const [historicalReceipts, setHistoricalReceipts] = useState<InboundReceipt[]>([]);

  useEffect(() => {
    if (supplier) {
      setCurrentSupplier(supplier);
      setEditBrand(supplier.brand_name || supplier.name);
      setEditLegalName(supplier.legal_name || '');
      setEditInn(supplier.inn || '');
      setEditPhone(supplier.phone || '');
      setEditSecondaryPhone(supplier.secondary_phone || '');
      setEditAddress(supplier.address || '');
      setEditRegion(supplier.region || '');
      setEditNotes(supplier.notes || '');

      const sup = supplier.supervisors?.[0];
      setSupervisorName(sup?.name || '');
      setSupervisorPhone(sup?.phone || '');
      setSupervisorEmail(sup?.email || '');

      loadSupplierData(supplier.id);
    }
  }, [supplier]);

  const loadSupplierData = async (supplierId: string) => {
    setLoading(true);
    try {
      const [prods, receipts] = await Promise.all([
        quickAccessService.getProductsForSupplier(supplierId),
        quickAccessService.getInboundReceipts(),
      ]);
      setCatalogProducts(prods);

      const filteredReceipts = receipts.filter(
        (r) =>
          r.supplierId === supplierId ||
          (r.supplier && r.supplier.toLowerCase() === (supplier?.name || '').toLowerCase())
      );
      setHistoricalReceipts(filteredReceipts);

      // Load all master products for selection dropdown
      setAllMasterProducts(db.getProducts(true));
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen || !currentSupplier) return null;

  const handleSaveOverview = async () => {
    setIsSavingOverview(true);
    try {
      const res = await quickAccessService.updateSupplier(currentSupplier.id, {
        brand_name: editBrand,
        legal_name: editLegalName,
        inn: editInn,
        phone: editPhone,
        secondary_phone: editSecondaryPhone,
        address: editAddress,
        region: editRegion,
        notes: editNotes,
      });
      if (res.success && res.supplier) {
        setCurrentSupplier(res.supplier);
        onSupplierUpdated(res.supplier);
      }
    } finally {
      setIsSavingOverview(false);
    }
  };

  const handleSaveSupervisor = async () => {
    const supervisorRecord: SupplierSupervisor = {
      id: currentSupplier.supervisors?.[0]?.id || `supv-${Date.now()}`,
      name: supervisorName.trim(),
      phone: supervisorPhone.trim(),
      email: supervisorEmail.trim(),
    };
    const res = await quickAccessService.updateSupplier(currentSupplier.id, {
      supervisors: [supervisorRecord],
    });
    if (res.success && res.supplier) {
      setCurrentSupplier(res.supplier);
      onSupplierUpdated(res.supplier);
    }
  };

  const handleSaveAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAgent?.name || !editingAgent?.phone) return;

    const res = await quickAccessService.saveSupplierAgent(currentSupplier.id, editingAgent);
    if (res.success && res.supplier) {
      setCurrentSupplier(res.supplier);
      onSupplierUpdated(res.supplier);
      setIsAgentModalOpen(false);
      setEditingAgent(null);
    }
  };

  const handleDeleteAgent = async (agentId: string) => {
    if (!confirm('Haqiqatan ham ushbu agentni o‘chirmoqchimisiz?')) return;
    const res = await quickAccessService.deleteSupplierAgent(currentSupplier.id, agentId);
    if (res.success) {
      const updatedAgents = (currentSupplier.agents || []).filter((a) => a.id !== agentId);
      const updated = { ...currentSupplier, agents: updatedAgents };
      setCurrentSupplier(updated);
      onSupplierUpdated(updated);
    }
  };

  const handleLinkProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (linkMode === 'existing') {
        if (!selectedProductId) return;
        const res = await quickAccessService.linkProductToSupplier(currentSupplier.id, {
          productId: selectedProductId,
          agreedCost: agreedCost ? Number(agreedCost) : undefined,
          supplierSku: supplierSku.trim() || undefined,
          packagingType,
          unitsPerPackage: Number(unitsPerPackage) || 1,
        });
        if (res.success) {
          setIsLinkingOpen(false);
          loadSupplierData(currentSupplier.id);
          onProductLinked?.();
        }
      } else {
        if (!newProductName.trim()) return;
        const res = await quickAccessService.linkProductToSupplier(currentSupplier.id, {
          isNewProduct: true,
          agreedCost: agreedCost ? Number(agreedCost) : undefined,
          supplierSku: supplierSku.trim() || undefined,
          packagingType,
          unitsPerPackage: Number(unitsPerPackage) || 1,
          newProductData: {
            name: newProductName.trim(),
            price: Number(newProductPrice) || 0,
            costPrice: agreedCost ? Number(agreedCost) : 0,
            barcode: newProductBarcode.trim() || undefined,
            unit: packagingType,
          },
        });
        if (res.success) {
          setIsLinkingOpen(false);
          loadSupplierData(currentSupplier.id);
          onProductLinked?.();
        }
      }
    } catch (err: any) {
      alert(err.message || 'Xatolik yuz berdi');
    }
  };

  const handleUnlinkProduct = async (productId: string) => {
    if (!confirm('Ushbu mahsulotni ushbu yetkazib beruvchi katalogidan uzmoqchimisiz?')) return;
    const ok = await quickAccessService.unlinkProductFromSupplier(currentSupplier.id, productId);
    if (ok) {
      loadSupplierData(currentSupplier.id);
      onProductLinked?.();
    }
  };

  const filteredCatalog = catalogProducts.filter((p) => {
    if (!catalogSearch.trim()) return true;
    const q = catalogSearch.toLowerCase().trim();
    return (
      p.name.toLowerCase().includes(q) ||
      (p.barcode && p.barcode.includes(q)) ||
      (p.sku && p.sku.toLowerCase().includes(q))
    );
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden border border-stone-200">
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-stone-200 bg-stone-50/80">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-xl bg-red-100 text-red-700 flex items-center justify-center font-bold text-lg flex-shrink-0 shadow-sm border border-red-200">
              {currentSupplier.name.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-black text-stone-900 truncate">
                  {currentSupplier.name}
                </h2>
                {currentSupplier.status === 'ARCHIVED' ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                    Arxivlangan
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                    Faol
                  </span>
                )}
                {currentSupplier.is_test && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800">
                    Test / Demo
                  </span>
                )}
              </div>
              <p className="text-xs text-stone-500 truncate flex items-center gap-2 mt-0.5">
                <span>INN: {currentSupplier.inn || 'Kiritilmagan'}</span>
                <span>•</span>
                <span>Katalog: {catalogProducts.length} ta tovar</span>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-stone-400 hover:text-stone-700 hover:bg-stone-200/60 rounded-xl transition-all cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center overflow-x-auto border-b border-stone-200 bg-white px-2 sm:px-4 scrollbar-none text-xs font-semibold">
          {[
            { key: 'overview', label: 'Umumiy ma’lumotlar', icon: Building2 },
            {
              key: 'catalog',
              label: `Katalog (${catalogProducts.length})`,
              icon: Package,
            },
            {
              key: 'agents',
              label: `Agentlar (${currentSupplier.agents?.length || 0})`,
              icon: Phone,
            },
            { key: 'supervisor', label: 'Supervisor', icon: UserCheck },
            { key: 'schedule', label: 'Tashrif jadvali', icon: Calendar },
            {
              key: 'receipts',
              label: `Nakladnoylar (${historicalReceipts.length})`,
              icon: FileText,
            },
            { key: 'price_history', label: 'Xarid narxlari', icon: TrendingUp },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key as TabKey)}
                className={`flex items-center gap-2 py-3 px-3.5 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                  isActive
                    ? 'border-red-600 text-red-600 font-bold bg-red-50/40'
                    : 'border-transparent text-stone-600 hover:text-stone-900 hover:bg-stone-50'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-red-600' : 'text-stone-400'}`} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab Content Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-stone-50/50">
          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-6 max-w-3xl">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Brend nomi (Savdo belgisi)
                  </label>
                  <input
                    type="text"
                    value={editBrand}
                    onChange={(e) => setEditBrand(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-red-500 outline-none"
                    placeholder="Masalan: Coca-Cola, Nestle, Hayot"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Yuridik nomi (MChJ / XK / YaTT)
                  </label>
                  <input
                    type="text"
                    value={editLegalName}
                    onChange={(e) => setEditLegalName(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-red-500 outline-none"
                    placeholder="MChJ to‘liq yuridik nomi"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    INN (STIR)
                  </label>
                  <input
                    type="text"
                    value={editInn}
                    onChange={(e) => setEditInn(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-red-500 outline-none"
                    placeholder="9 xonali INN"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Asosiy telefon raqami
                  </label>
                  <input
                    type="text"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-red-500 outline-none"
                    placeholder="+998 90 123 45 67"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Qo‘shimcha / Ofis telefoni
                  </label>
                  <input
                    type="text"
                    value={editSecondaryPhone}
                    onChange={(e) => setEditSecondaryPhone(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-red-500 outline-none"
                    placeholder="+998 71 200 00 00"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Hudud / Viloyat
                  </label>
                  <input
                    type="text"
                    value={editRegion}
                    onChange={(e) => setEditRegion(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-red-500 outline-none"
                    placeholder="Toshkent viloyati / Chirchiq"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Yuridik yoki ombor manzili
                  </label>
                  <input
                    type="text"
                    value={editAddress}
                    onChange={(e) => setEditAddress(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-red-500 outline-none"
                    placeholder="Shahar, ko‘cha, bino raqami"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Ichki eslatmalar va shartnoma shartlari
                  </label>
                  <textarea
                    rows={3}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-red-500 outline-none"
                    placeholder="To‘lov muddati (konsignatsiya), chegirma foizlari, qaytarish tartibi va h.k."
                  />
                </div>
              </div>

              {/* Financial Snapshot */}
              <div className="p-4 bg-white rounded-xl border border-stone-200 grid grid-cols-2 sm:grid-cols-4 gap-4 text-center">
                <div>
                  <span className="block text-[11px] text-stone-500 font-semibold">
                    Joriy qarzimiz
                  </span>
                  <span className="text-sm font-black text-red-600">
                    {(currentSupplier.current_debt || 0).toLocaleString()} so‘m
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-stone-500 font-semibold">
                    Umumiy xaridlar
                  </span>
                  <span className="text-sm font-black text-stone-800">
                    {(currentSupplier.total_purchases || 0).toLocaleString()} so‘m
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-stone-500 font-semibold">
                    Jami to‘langan
                  </span>
                  <span className="text-sm font-black text-emerald-600">
                    {(currentSupplier.total_paid || 0).toLocaleString()} so‘m
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-stone-500 font-semibold">
                    Nakladnoylar soni
                  </span>
                  <span className="text-sm font-black text-blue-600">
                    {historicalReceipts.length} ta
                  </span>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  onClick={handleSaveOverview}
                  disabled={isSavingOverview}
                  className="px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold shadow-md shadow-red-600/20 active:scale-95 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-4 h-4" />
                  <span>{isSavingOverview ? 'Saqlanmoqda...' : 'Ma’lumotlarni saqlash'}</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 2: SEPARATE SUPPLIER PRODUCT CATALOG */}
          {activeTab === 'catalog' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={catalogSearch}
                    onChange={(e) => setCatalogSearch(e.target.value)}
                    placeholder="Ushbu yetkazib beruvchi tovarlaridan qidirish..."
                    className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-red-500 outline-none"
                  />
                </div>
                <button
                  onClick={() => {
                    setIsLinkingOpen(true);
                    setSelectedProductId('');
                    setAgreedCost('');
                    setSupplierSku('');
                  }}
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold shadow-sm active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>+ Mahsulot biriktirish</span>
                </button>
              </div>

              {/* Product linking modal */}
              {isLinkingOpen && (
                <div className="p-4 bg-white rounded-2xl border-2 border-red-200 shadow-md space-y-4 animate-scale-in">
                  <div className="flex items-center justify-between border-b border-stone-200 pb-2">
                    <h3 className="text-xs font-black text-stone-900 uppercase tracking-wider">
                      Firma katalogiga mahsulot qo‘shish
                    </h3>
                    <button
                      onClick={() => setIsLinkingOpen(false)}
                      className="p-1 text-stone-400 hover:text-stone-700 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setLinkMode('existing')}
                      className={`flex-1 py-1.5 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                        linkMode === 'existing'
                          ? 'bg-red-50 border-red-500 text-red-700'
                          : 'bg-stone-50 border-stone-200 text-stone-600'
                      }`}
                    >
                      Mavjud mahsulotlar bazasidan tanlash
                    </button>
                    <button
                      type="button"
                      onClick={() => setLinkMode('new')}
                      className={`flex-1 py-1.5 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                        linkMode === 'new'
                          ? 'bg-red-50 border-red-500 text-red-700'
                          : 'bg-stone-50 border-stone-200 text-stone-600'
                      }`}
                    >
                      Yangi mahsulot yaratish & biriktirish
                    </button>
                  </div>

                  <form onSubmit={handleLinkProduct} className="space-y-3">
                    {linkMode === 'existing' ? (
                      <div>
                        <label className="block text-[11px] font-bold text-stone-700 mb-1">
                          Product Master katalogidan tovar:
                        </label>
                        <select
                          value={selectedProductId}
                          onChange={(e) => {
                            setSelectedProductId(e.target.value);
                            const found = allMasterProducts.find((p) => p.id === e.target.value);
                            if (found) {
                              setAgreedCost(String(found.cost_price || ''));
                              setPackagingType(found.unit || 'dona');
                            }
                          }}
                          className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-red-500 outline-none"
                          required
                        >
                          <option value="">-- Tovarni tanlang --</option>
                          {allMasterProducts.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} ({p.barcode || 'Shtrix-kodsiz'}) — {p.price.toLocaleString()} so‘m
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-bold text-stone-700 mb-1">
                            Yangi mahsulot nomi:
                          </label>
                          <input
                            type="text"
                            value={newProductName}
                            onChange={(e) => setNewProductName(e.target.value)}
                            placeholder="Masalan: Coca-Cola Vanilla 1.5L"
                            className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-red-500 outline-none"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-stone-700 mb-1">
                            Sotish narxi (Do‘konda):
                          </label>
                          <input
                            type="number"
                            value={newProductPrice}
                            onChange={(e) => setNewProductPrice(e.target.value)}
                            placeholder="14000"
                            className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-red-500 outline-none"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-stone-700 mb-1">
                            Shtrix-kod (ixtiyoriy):
                          </label>
                          <input
                            type="text"
                            value={newProductBarcode}
                            onChange={(e) => setNewProductBarcode(e.target.value)}
                            placeholder="Skaner qiling yoki bo‘sh qoldiring"
                            className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-red-500 outline-none"
                          />
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                      <div>
                        <label className="block text-[11px] font-bold text-stone-700 mb-1">
                          Kelishilgan xarid narxi:
                        </label>
                        <input
                          type="number"
                          value={agreedCost}
                          onChange={(e) => setAgreedCost(e.target.value)}
                          placeholder="10000"
                          className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-red-500 outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-stone-700 mb-1">
                          Yetkazib beruvchi kodi (SKU):
                        </label>
                        <input
                          type="text"
                          value={supplierSku}
                          onChange={(e) => setSupplierSku(e.target.value)}
                          placeholder="Firma nakladnoy kodi"
                          className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-red-500 outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-stone-700 mb-1">
                          Qadoq turi:
                        </label>
                        <select
                          value={packagingType}
                          onChange={(e) => setPackagingType(e.target.value)}
                          className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-red-500 outline-none"
                        >
                          <option value="dona">Dona</option>
                          <option value="kg">Kilogramm (kg)</option>
                          <option value="litr">Litr</option>
                          <option value="pachka">Pachka</option>
                          <option value="blok">Blok</option>
                          <option value="quti">Quti / Karobka</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-stone-700 mb-1">
                          Blokda nechta dona?
                        </label>
                        <input
                          type="number"
                          min="1"
                          value={unitsPerPackage}
                          onChange={(e) => setUnitsPerPackage(e.target.value)}
                          className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-red-500 outline-none"
                        />
                      </div>
                    </div>

                    <p className="text-[11px] text-amber-700 bg-amber-50 p-2 rounded-lg border border-amber-200">
                      ℹ️ <strong>Eslatma:</strong> Katalogga tovar qo‘shish faqat yetkazib beruvchi ro‘yxatini boyitadi. Ombor qoldig‘i ko‘paymaydi — qoldiq faqat tovar kirimi (nakladnoy) tasdiqlanganda oshadi.
                    </p>

                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setIsLinkingOpen(false)}
                        className="px-3 py-1.5 text-xs text-stone-600 hover:bg-stone-100 rounded-lg cursor-pointer"
                      >
                        Bekor qilish
                      </button>
                      <button
                        type="submit"
                        className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold cursor-pointer"
                      >
                        Biriktirish
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* Table of Products */}
              {filteredCatalog.length === 0 ? (
                <div className="p-8 text-center bg-white rounded-2xl border border-stone-200 text-stone-500">
                  <Package className="w-10 h-10 text-stone-300 mx-auto mb-2" />
                  <p className="text-sm font-semibold">
                    Ushbu yetkazib beruvchiga hali tovarlar biriktirilmagan.
                  </p>
                  <p className="text-xs text-stone-400 mt-1">
                    Yuqoridagi "+ Mahsulot biriktirish" tugmasi orqali katalog yarating.
                  </p>
                </div>
              ) : (
                <div className="bg-white rounded-xl border border-stone-200 overflow-hidden shadow-sm">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-stone-50 border-b border-stone-200 text-stone-600 uppercase text-[10px] font-bold">
                        <tr>
                          <th className="py-2.5 px-3">Mahsulot</th>
                          <th className="py-2.5 px-3">Shtrix-kod / SKU</th>
                          <th className="py-2.5 px-3">Birligi</th>
                          <th className="py-2.5 px-3">Kelishilgan narx</th>
                          <th className="py-2.5 px-3">Sotish narxi</th>
                          <th className="py-2.5 px-3">Omborda</th>
                          <th className="py-2.5 px-3 text-right">Amal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {filteredCatalog.map((prod) => (
                          <tr key={prod.id} className="hover:bg-stone-50/70 transition-colors">
                            <td className="py-2.5 px-3">
                              <div className="flex items-center gap-2">
                                <img
                                  src={prod.image}
                                  alt={prod.name}
                                  className="w-8 h-8 rounded-lg object-cover bg-stone-100 border border-stone-200 flex-shrink-0"
                                  onError={(e: any) => {
                                    e.target.src =
                                      'https://images.unsplash.com/photo-1542838132-92c53300491e?w=200&auto=format&fit=crop&q=80';
                                  }}
                                />
                                <div>
                                  <span className="font-bold text-stone-900 block truncate max-w-[220px]">
                                    {prod.name}
                                  </span>
                                  {prod.brand && (
                                    <span className="text-[10px] text-stone-400 block">
                                      {prod.brand}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="py-2.5 px-3 font-mono text-[11px] text-stone-600">
                              <div>{prod.barcode || '—'}</div>
                              {(prod as any).supplier_sku && (
                                <div className="text-[10px] text-stone-400">
                                  SKU: {(prod as any).supplier_sku}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3">
                              <span className="px-2 py-0.5 rounded bg-stone-100 text-stone-700 font-semibold text-[10px]">
                                {prod.unit || 'dona'}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 font-bold text-stone-900">
                              {(prod as any).supplier_cost_price !== undefined
                                ? `${Number((prod as any).supplier_cost_price).toLocaleString()} so‘m`
                                : `${(prod.cost_price || 0).toLocaleString()} so‘m`}
                            </td>
                            <td className="py-2.5 px-3 font-bold text-red-600">
                              {prod.price.toLocaleString()} so‘m
                            </td>
                            <td className="py-2.5 px-3">
                              <span
                                className={`font-semibold ${
                                  (prod.stock_quantity ?? (prod as any).stockQuantity ?? 0) > 0
                                    ? 'text-emerald-700'
                                    : 'text-stone-400'
                                }`}
                              >
                                {prod.stock_quantity ?? (prod as any).stockQuantity ?? 0} {prod.unit || 'dona'}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <button
                                onClick={() => handleUnlinkProduct(prod.id)}
                                className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-all cursor-pointer"
                                title="Katalogdan o‘chirish"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: AGENTS & PHONES */}
          {activeTab === 'agents' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-bold text-stone-800">
                    Mas’ul savdo agentlari va ekspeditorlar
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    Buyurtma berish, qabul qilish va tashrif kunlari jadvali
                  </p>
                </div>
                <button
                  onClick={() => {
                    setEditingAgent({
                      name: '',
                      phone: '',
                      role: 'Savdo agenti',
                      visit_days: [],
                      visit_time: '10:00 - 12:00',
                    });
                    setIsAgentModalOpen(true);
                  }}
                  className="px-3.5 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold shadow-sm active:scale-95 transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>+ Yangi agent</span>
                </button>
              </div>

              {/* Agent Form Drawer */}
              {isAgentModalOpen && editingAgent && (
                <div className="p-4 bg-white rounded-2xl border-2 border-red-200 shadow-md space-y-3">
                  <div className="flex items-center justify-between border-b pb-2">
                    <span className="text-xs font-bold text-stone-900">
                      {editingAgent.id ? 'Agentni tahrirlash' : 'Yangi agent ma’lumotlari'}
                    </span>
                    <button
                      onClick={() => setIsAgentModalOpen(false)}
                      className="p-1 text-stone-400 hover:text-stone-700"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <form onSubmit={handleSaveAgent} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-stone-700 mb-1">
                          Ismi va familiyasi:
                        </label>
                        <input
                          type="text"
                          value={editingAgent.name || ''}
                          onChange={(e) =>
                            setEditingAgent({ ...editingAgent, name: e.target.value })
                          }
                          required
                          placeholder="Alisher Zokirov"
                          className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-red-500 outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-stone-700 mb-1">
                          Telefon raqami:
                        </label>
                        <input
                          type="text"
                          value={editingAgent.phone || ''}
                          onChange={(e) =>
                            setEditingAgent({ ...editingAgent, phone: e.target.value })
                          }
                          required
                          placeholder="+998 90 123 45 67"
                          className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-red-500 outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-stone-700 mb-1">
                          Lavozimi:
                        </label>
                        <input
                          type="text"
                          value={editingAgent.role || ''}
                          onChange={(e) =>
                            setEditingAgent({ ...editingAgent, role: e.target.value })
                          }
                          placeholder="Savdo vakili / Haydovchi"
                          className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-red-500 outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-stone-700 mb-1">
                        Haftalik tashrif kunlari:
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {WEEK_DAYS.map((day) => {
                          const isSelected = editingAgent.visit_days?.includes(day);
                          return (
                            <button
                              type="button"
                              key={day}
                              onClick={() => {
                                const currentDays = editingAgent.visit_days || [];
                                const nextDays = isSelected
                                  ? currentDays.filter((d) => d !== day)
                                  : [...currentDays, day];
                                setEditingAgent({ ...editingAgent, visit_days: nextDays });
                              }}
                              className={`px-3 py-1 text-xs rounded-lg font-bold border transition-all cursor-pointer ${
                                isSelected
                                  ? 'bg-red-600 border-red-600 text-white'
                                  : 'bg-stone-50 border-stone-200 text-stone-600 hover:bg-stone-100'
                              }`}
                            >
                              {day}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-stone-700 mb-1">
                          Tashrif vaqti (soat):
                        </label>
                        <input
                          type="text"
                          value={editingAgent.visit_time || ''}
                          onChange={(e) =>
                            setEditingAgent({ ...editingAgent, visit_time: e.target.value })
                          }
                          placeholder="09:30 - 11:00"
                          className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-red-500 outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-stone-700 mb-1">
                          Qo‘shimcha izoh:
                        </label>
                        <input
                          type="text"
                          value={editingAgent.notes || ''}
                          onChange={(e) =>
                            setEditingAgent({ ...editingAgent, notes: e.target.value })
                          }
                          placeholder="Telegram username yoki mashina raqami"
                          className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-red-500 outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setIsAgentModalOpen(false)}
                        className="px-3 py-1.5 text-xs text-stone-600 hover:bg-stone-100 rounded-lg cursor-pointer"
                      >
                        Bekor qilish
                      </button>
                      <button
                        type="submit"
                        className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold cursor-pointer"
                      >
                        Agentni saqlash
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* Agent Cards List */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {(currentSupplier.agents || []).length === 0 ? (
                  <div className="col-span-2 p-6 text-center bg-white rounded-xl border border-stone-200 text-stone-500">
                    <Phone className="w-8 h-8 text-stone-300 mx-auto mb-2" />
                    <p className="text-xs font-semibold">
                      Agentlar ro‘yxati bo‘sh. Yuqoridagi tugma orqali agent qo‘shing.
                    </p>
                  </div>
                ) : (
                  currentSupplier.agents?.map((agent) => (
                    <div
                      key={agent.id}
                      className="p-4 bg-white rounded-xl border border-stone-200 shadow-sm flex flex-col justify-between space-y-3"
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <h4 className="font-bold text-stone-900 text-sm">{agent.name}</h4>
                          <span className="text-[11px] text-stone-500 block">
                            {agent.role || 'Savdo agenti'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => {
                              setEditingAgent(agent);
                              setIsAgentModalOpen(true);
                            }}
                            className="p-1.5 text-stone-400 hover:text-stone-700 rounded-lg hover:bg-stone-100"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDeleteAgent(agent.id)}
                            className="p-1.5 text-stone-400 hover:text-red-600 rounded-lg hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <a
                          href={`tel:${agent.phone}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded-lg text-xs font-bold border border-emerald-200 transition-colors"
                        >
                          <Phone className="w-3.5 h-3.5" />
                          <span>{agent.phone}</span>
                        </a>
                        {agent.visit_time && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-stone-500">
                            <Clock className="w-3 h-3 text-stone-400" />
                            <span>{agent.visit_time}</span>
                          </span>
                        )}
                      </div>

                      {/* Visit Days Badges */}
                      {agent.visit_days && agent.visit_days.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-1 border-t border-stone-100">
                          {agent.visit_days.map((d) => (
                            <span
                              key={d}
                              className="px-2 py-0.5 rounded text-[10px] font-bold bg-stone-100 text-stone-700"
                            >
                              {d}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* TAB 4: SUPERVISOR */}
          {activeTab === 'supervisor' && (
            <div className="p-6 bg-white rounded-2xl border border-stone-200 max-w-xl space-y-4 shadow-sm">
              <div>
                <h3 className="text-sm font-bold text-stone-900">
                  Firma rahbari yoki Supervisor ma’lumotlari
                </h3>
                <p className="text-xs text-stone-500">
                  Shartnoma, moliyaviy kelishmovchiliklar yoki bonus masalalari bo‘yicha bog‘lanish
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Supervisor / Boshliq F.I.Sh:
                  </label>
                  <input
                    type="text"
                    value={supervisorName}
                    onChange={(e) => setSupervisorName(e.target.value)}
                    placeholder="Masalan: Jamshid Qodirov"
                    className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-red-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    To‘g‘ridan-to‘g‘ri telefon raqami:
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={supervisorPhone}
                      onChange={(e) => setSupervisorPhone(e.target.value)}
                      placeholder="+998 90 999 88 77"
                      className="flex-1 px-3 py-2 text-xs bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-red-500 outline-none"
                    />
                    {supervisorPhone && (
                      <a
                        href={`tel:${supervisorPhone}`}
                        className="px-3 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold flex items-center gap-1 shadow-sm"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        <span>Qo‘ng‘iroq</span>
                      </a>
                    )}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Elektron pochta (E-mail):
                  </label>
                  <input
                    type="email"
                    value={supervisorEmail}
                    onChange={(e) => setSupervisorEmail(e.target.value)}
                    placeholder="supervisor@coca-cola.uz"
                    className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-red-500 outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  onClick={handleSaveSupervisor}
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold shadow-md shadow-red-600/20 active:scale-95 transition-all flex items-center gap-2 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Supervisor ma’lumotini saqlash</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 5: WEEKLY SCHEDULE */}
          {activeTab === 'schedule' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-xs font-bold text-stone-800">
                  Haftalik agentlar tashrif jadvali (Dushanba - Yakshanba)
                </h3>
                <p className="text-[11px] text-stone-500">
                  Qaysi kuni qaysi agent do‘konga tashrif buyurishi va buyurtma olishi rejalashtirilgan
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5">
                {WEEK_DAYS.map((day) => {
                  const visitingAgents = (currentSupplier.agents || []).filter((a) =>
                    a.visit_days?.includes(day)
                  );
                  const isToday =
                    [
                      'Yakshanba',
                      'Dushanba',
                      'Seshanba',
                      'Chorshanba',
                      'Payshanba',
                      'Juma',
                      'Shanba',
                    ][new Date().getDay()] === day;

                  return (
                    <div
                      key={day}
                      className={`p-3 rounded-xl border flex flex-col min-h-[140px] ${
                        isToday
                          ? 'bg-red-50/80 border-red-300 ring-1 ring-red-400'
                          : 'bg-white border-stone-200'
                      }`}
                    >
                      <div className="flex items-center justify-between border-b border-stone-100 pb-1 mb-2">
                        <span
                          className={`text-xs font-black ${
                            isToday ? 'text-red-700' : 'text-stone-800'
                          }`}
                        >
                          {day}
                        </span>
                        {isToday && (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-red-600 text-white">
                            Bugun
                          </span>
                        )}
                      </div>

                      {visitingAgents.length === 0 ? (
                        <div className="flex-1 flex items-center justify-center text-center text-stone-300 text-[11px]">
                          Tashrif yo‘q
                        </div>
                      ) : (
                        <div className="space-y-1.5 flex-1">
                          {visitingAgents.map((ag) => (
                            <div
                              key={ag.id}
                              className="p-1.5 rounded-lg bg-stone-50 border border-stone-200 text-[11px]"
                            >
                              <span className="font-bold text-stone-900 block truncate">
                                {ag.name}
                              </span>
                              <div className="flex items-center justify-between text-[10px] text-stone-500 mt-0.5">
                                <span>{ag.visit_time || 'Kutilmoqda'}</span>
                                <a
                                  href={`tel:${ag.phone}`}
                                  className="text-emerald-700 font-bold hover:underline"
                                >
                                  Aloqa
                                </a>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 6: INBOUND RECEIPTS HISTORY */}
          {activeTab === 'receipts' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-bold text-stone-800">
                    Ushbu ta’minotchi bo‘yicha tasdiqlangan nakladnoylar
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    Barcha kirim fakturalari va jami xarid summalar tarixi
                  </p>
                </div>
              </div>

              {historicalReceipts.length === 0 ? (
                <div className="p-8 text-center bg-white rounded-xl border border-stone-200 text-stone-500">
                  <FileText className="w-8 h-8 text-stone-300 mx-auto mb-2" />
                  <p className="text-xs font-semibold">
                    Ushbu ta’minotchi bo‘yicha hali kirim nakladnoylari mavjud emas.
                  </p>
                </div>
              ) : (
                <div className="bg-white rounded-xl border border-stone-200 overflow-hidden shadow-sm">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-stone-50 border-b border-stone-200 text-stone-600 uppercase text-[10px] font-bold">
                      <tr>
                        <th className="py-2.5 px-3">Sana</th>
                        <th className="py-2.5 px-3">Nakladnoy №</th>
                        <th className="py-2.5 px-3">Tovarlar soni</th>
                        <th className="py-2.5 px-3">Kirim summasi</th>
                        <th className="py-2.5 px-3">To‘lov holati</th>
                        <th className="py-2.5 px-3">Qabul qildi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {historicalReceipts.map((rcpt) => (
                        <tr key={rcpt.id} className="hover:bg-stone-50 transition-colors">
                          <td className="py-2.5 px-3 text-stone-600 font-medium">
                            {(rcpt.arrivalDate || (rcpt as any).createdAt || '').slice(0, 10)}
                          </td>
                          <td className="py-2.5 px-3 font-mono font-bold text-stone-900">
                            {rcpt.invoiceNumber || rcpt.receiptNumber || rcpt.id}
                          </td>
                          <td className="py-2.5 px-3 text-stone-700">
                            {rcpt.items?.length || 0} xil tovar
                          </td>
                          <td className="py-2.5 px-3 font-black text-stone-900">
                            {((rcpt.totalCostAmount ?? rcpt.totalAmount) || 0).toLocaleString()} so‘m
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                rcpt.paymentStatus === 'PAID'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {rcpt.paymentStatus === 'PAID' ? 'To‘langan' : 'Qarz (Nasiya)'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-stone-500">
                            {(rcpt as any).receivedBy || rcpt.branch || 'Admin'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 7: HISTORICAL PURCHASE PRICES */}
          {activeTab === 'price_history' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-xs font-bold text-stone-800">
                  Xarid narxlarining o‘zgarish dinamikasi
                </h3>
                <p className="text-[11px] text-stone-500">
                  O‘tgan kirimlardagi narxlar tahlili va mahsulotlar tannarxi o‘zgarishi
                </p>
              </div>

              <div className="bg-white rounded-xl border border-stone-200 p-4 shadow-sm">
                <div className="space-y-3">
                  {catalogProducts.map((prod) => {
                    return (
                      <div
                        key={prod.id}
                        className="flex items-center justify-between p-2.5 rounded-lg border border-stone-100 hover:bg-stone-50"
                      >
                        <div>
                          <span className="font-bold text-xs text-stone-900 block">
                            {prod.name}
                          </span>
                          <span className="text-[10px] text-stone-400">
                            Shtrix: {prod.barcode || '—'}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-xs font-black text-stone-900 block">
                            {(prod as any).supplier_cost_price !== undefined
                              ? `${Number((prod as any).supplier_cost_price).toLocaleString()} so‘m`
                              : `${(prod.cost_price || 0).toLocaleString()} so‘m`}
                          </span>
                          <span className="text-[10px] text-emerald-600 font-semibold">
                            Sotuv: {prod.price.toLocaleString()} so‘m
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-3 sm:p-4 bg-stone-50 border-t border-stone-200 flex justify-between items-center text-xs">
          <span className="text-stone-500 font-mono text-[11px]">
            ID: {currentSupplier.id}
          </span>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-stone-200 hover:bg-stone-300 text-stone-800 rounded-xl font-bold cursor-pointer transition-all"
          >
            Yopish
          </button>
        </div>
      </div>
    </div>
  );
};
