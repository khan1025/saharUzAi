import React, { useState, useEffect } from 'react';
import {
  X,
  Printer,
  Sliders,
  RotateCcw,
  Sparkles,
  Download,
  Copy,
  CheckCircle2,
  AlertCircle,
  Eye,
  Settings,
  Layers,
  ShoppingBag,
  ExternalLink,
  ChevronRight,
  Plus,
  Trash2,
  Edit3,
  Check,
  Share2,
} from 'lucide-react';
import {
  SaharReceiptDocument,
  SaharReceiptData,
  REFERENCE_RECEIPT_SAMPLE,
  ReceiptItem,
} from './SaharReceiptDocument';
import { printingService } from '../../../services/printingService';
import { db } from '../../../services/database';
import { PosPrinter } from '../../../types';
import { ReceiptShareTransferModal } from './ReceiptShareTransferModal';

export interface PremiumReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialData?: Partial<SaharReceiptData>;
  onSaleCompleted?: boolean;
}

export const PremiumReceiptModal: React.FC<PremiumReceiptModalProps> = ({
  isOpen,
  onClose,
  initialData,
}) => {
  const [receiptData, setReceiptData] = useState<SaharReceiptData>({
    ...REFERENCE_RECEIPT_SAMPLE,
    ...initialData,
  });

  const [activeTab, setActiveTab] = useState<'both' | 'receipt' | 'bookmark' | 'thermal_bw'>('both');
  const [showEditor, setShowEditor] = useState<boolean>(false);
  const [printers, setPrinters] = useState<PosPrinter[]>([]);
  const [selectedPrinterId, setSelectedPrinterId] = useState<string>('');
  const [selectedPaperWidth, setSelectedPaperWidth] = useState<'80mm' | '58mm'>('80mm');
  const [isPrinting, setIsPrinting] = useState<boolean>(false);
  const [showShareModal, setShowShareModal] = useState<boolean>(false);
  const [printStatus, setPrintStatus] = useState<{ success?: boolean; message?: string } | null>(null);

  // Sync initialData when modal opens
  useEffect(() => {
    if (initialData) {
      setReceiptData((prev) => ({
        ...prev,
        ...initialData,
      }));
    }
  }, [initialData]);

  // Load configured printers
  useEffect(() => {
    try {
      const pList = db.getPrinters();
      setPrinters(pList);
      const defPrinter = db.getDefaultPrinter('receipt') || pList[0];
      if (defPrinter) {
        setSelectedPrinterId(defPrinter.id);
        setSelectedPaperWidth((defPrinter.paperWidth as '80mm' | '58mm') || '80mm');
      }
    } catch (e) {
      console.warn('Printer loading error:', e);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  // Handle Hardware Thermal Print (Xprinter ESC/POS)
  const handleHardwarePrint = async () => {
    setIsPrinting(true);
    setPrintStatus(null);
    try {
      const printPayload = {
        receiptNumber: receiptData.receiptNumber || 'SHR-REC-44638',
        createdAt: new Date().toISOString(),
        branch: receiptData.storeName || 'Bosh Do‘kon',
        cashierName: receiptData.cashier || 'Oddiy xaridor',
        customerName: receiptData.customer || 'Oddiy xaridor (Noma’lum)',
        customerPhone: receiptData.customerPhone,
        items: (receiptData.items || []).map((it) => ({
          productName: it.productName,
          quantity: it.quantity,
          price: it.price,
          total: it.total,
          weightVolume: it.weightVolume,
        })),
        totalAmount: receiptData.totalAmount || 0,
        cashbackRedeemed: receiptData.cashbackRedeemed || 0,
        netPaidAmount: receiptData.netPaidAmount || 0,
        paymentMethod: receiptData.paymentMethod || 'Naqd',
        cashbackEarned: receiptData.cashbackEarned || 0,
      };

      const result = await printingService.printReceipt(printPayload, {
        printerId: selectedPrinterId || undefined,
        paperWidth: selectedPaperWidth,
        requestedBy: receiptData.cashier || 'Kassir',
      });

      if (result.success) {
        setPrintStatus({
          success: true,
          message: `Chek muvaffaqiyatli ${result.printerName || 'Xprinter'} orqali chop etildi!`,
        });
      } else {
        setPrintStatus({
          success: false,
          message: result.error || 'Printerning ulanishida xatolik yuz berdi.',
        });
      }
    } catch (err: any) {
      setPrintStatus({
        success: false,
        message: err.message || 'Chop etish xatosi.',
      });
    } finally {
      setIsPrinting(false);
    }
  };

  // Reset to reference sample
  const handleResetToSample = () => {
    setReceiptData({ ...REFERENCE_RECEIPT_SAMPLE });
  };

  // Add Item
  const handleAddItem = () => {
    const newItem: ReceiptItem = {
      id: `it-${Date.now()}`,
      productName: 'Yangi mahsulot',
      quantity: 1,
      price: 12000,
      total: 12000,
    };
    const updatedItems = [...(receiptData.items || []), newItem];
    const newTotal = updatedItems.reduce((acc, it) => acc + it.total, 0);
    const newCashback = Math.round(newTotal * 0.01);
    setReceiptData({
      ...receiptData,
      items: updatedItems,
      totalAmount: newTotal,
      netPaidAmount: newTotal,
      cashbackEarned: newCashback,
    });
  };

  // Delete Item
  const handleDeleteItem = (index: number) => {
    const updatedItems = (receiptData.items || []).filter((_, i) => i !== index);
    const newTotal = updatedItems.reduce((acc, it) => acc + it.total, 0);
    const newCashback = Math.round(newTotal * 0.01);
    setReceiptData({
      ...receiptData,
      items: updatedItems,
      totalAmount: newTotal,
      netPaidAmount: newTotal,
      cashbackEarned: newCashback,
    });
  };

  // Update item field
  const handleUpdateItem = (index: number, field: keyof ReceiptItem, val: any) => {
    const updatedItems = [...(receiptData.items || [])];
    const it = { ...updatedItems[index], [field]: val };
    if (field === 'quantity' || field === 'price') {
      it.total = (Number(it.quantity) || 0) * (Number(it.price) || 0);
    }
    updatedItems[index] = it;
    const newTotal = updatedItems.reduce((acc, item) => acc + item.total, 0);
    const newCashback = Math.round(newTotal * 0.01);
    setReceiptData({
      ...receiptData,
      items: updatedItems,
      totalAmount: newTotal,
      netPaidAmount: newTotal,
      cashbackEarned: newCashback,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-stone-950/85 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-5xl h-[94vh] flex flex-col bg-stone-900 rounded-3xl shadow-2xl border border-stone-800 overflow-hidden text-stone-100">
        {/* ======================================================== */}
        {/* MODAL HEADER                                             */}
        {/* ======================================================== */}
        <div className="px-5 py-3.5 bg-stone-950 border-b border-stone-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-red-600 to-rose-700 flex items-center justify-center text-white shadow-md shadow-red-600/30">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-heading font-black text-base text-white tracking-tight">
                  SAHAR.UZ POS Chek Studiyasi
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-red-500/20 text-red-400 text-[10px] font-black uppercase border border-red-500/30">
                  80mm Xprinter Tayyor
                </span>
              </div>
              <p className="text-xs text-stone-400">
                Premium chakana xarid cheki va xatcho‘p vizualizatsiyasi
              </p>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowEditor(!showEditor)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                showEditor
                  ? 'bg-amber-500 text-stone-950 font-black'
                  : 'bg-stone-800 hover:bg-stone-700 text-stone-200'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Dinamik maydonlar</span>
            </button>

            <button
              type="button"
              onClick={handleResetToSample}
              title="Namunaviy holatga qaytarish"
              className="p-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-white transition-all"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-400 hover:text-white transition-all"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* ======================================================== */}
        {/* SUBHEADER CONTROLS & PRINTER TOOLBAR                     */}
        {/* ======================================================== */}
        <div className="px-5 py-2.5 bg-stone-900 border-b border-stone-800/80 flex flex-wrap items-center justify-between gap-3 shrink-0 text-xs">
          {/* View Mode Pills */}
          <div className="flex items-center bg-stone-950 p-1 rounded-xl border border-stone-800">
            <button
              type="button"
              onClick={() => setActiveTab('both')}
              className={`px-3 py-1 rounded-lg font-bold transition-all ${
                activeTab === 'both' ? 'bg-red-600 text-white shadow-xs' : 'text-stone-400 hover:text-white'
              }`}
            >
              Chek + Xatcho‘p (1:1)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('receipt')}
              className={`px-3 py-1 rounded-lg font-bold transition-all ${
                activeTab === 'receipt' ? 'bg-red-600 text-white shadow-xs' : 'text-stone-400 hover:text-white'
              }`}
            >
              Fiskal Chek (POS)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('bookmark')}
              className={`px-3 py-1 rounded-lg font-bold transition-all ${
                activeTab === 'bookmark' ? 'bg-red-600 text-white shadow-xs' : 'text-stone-400 hover:text-white'
              }`}
            >
              Kupon / Xatcho‘p
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('thermal_bw')}
              className={`px-3 py-1 rounded-lg font-bold transition-all ${
                activeTab === 'thermal_bw' ? 'bg-stone-800 text-white shadow-xs' : 'text-stone-400 hover:text-white'
              }`}
            >
              Termo 80mm B&W
            </button>
          </div>

          {/* Thermal Printer Hardware Action Bar */}
          <div className="flex items-center gap-2">
            {/* Paper Width */}
            <div className="flex items-center bg-stone-950 p-0.5 rounded-lg border border-stone-800 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setSelectedPaperWidth('80mm')}
                className={`px-2 py-0.5 rounded transition-all ${
                  selectedPaperWidth === '80mm' ? 'bg-stone-800 text-white' : 'text-stone-400 hover:text-white'
                }`}
              >
                80mm
              </button>
              <button
                type="button"
                onClick={() => setSelectedPaperWidth('58mm')}
                className={`px-2 py-0.5 rounded transition-all ${
                  selectedPaperWidth === '58mm' ? 'bg-stone-800 text-white' : 'text-stone-400 hover:text-white'
                }`}
              >
                58mm
              </button>
            </div>

            {/* Printer Selector */}
            <select
              value={selectedPrinterId}
              onChange={(e) => setSelectedPrinterId(e.target.value)}
              className="bg-stone-950 border border-stone-800 rounded-xl px-2.5 py-1 text-xs text-stone-200 focus:outline-none focus:ring-1 focus:ring-red-500 max-w-[180px]"
            >
              {printers.length > 0 ? (
                printers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.paperWidth}) {p.isDefault ? '★' : ''}
                  </option>
                ))
              ) : (
                <option value="">Standart Xprinter (LAN/Bridge)</option>
              )}
            </select>

            {/* Hardware Print Trigger */}
            <button
              type="button"
              disabled={isPrinting}
              onClick={handleHardwarePrint}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:bg-stone-800 text-white font-black text-xs shadow-md shadow-red-600/30 transition-all cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isPrinting ? 'Yuborilmoqda...' : 'Xprinterga chiqarish'}</span>
            </button>

            {/* Uzatish / Share Trigger */}
            <button
              type="button"
              onClick={() => setShowShareModal(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shadow-md shadow-emerald-600/30 transition-all cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Uzatish ↗</span>
            </button>

            {/* Native Browser Print */}
            <button
              type="button"
              onClick={() => window.print()}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 font-bold text-xs transition-all"
            >
              <span>Browser Print</span>
            </button>
          </div>
        </div>

        {/* Print Feedback Notification */}
        {printStatus && (
          <div
            className={`px-4 py-2 text-xs flex items-center justify-between border-b ${
              printStatus.success
                ? 'bg-emerald-950/80 text-emerald-300 border-emerald-800'
                : 'bg-rose-950/80 text-rose-300 border-rose-800'
            }`}
          >
            <div className="flex items-center gap-2">
              {printStatus.success ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              )}
              <span>{printStatus.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setPrintStatus(null)}
              className="text-stone-400 hover:text-white"
            >
              ✕
            </button>
          </div>
        )}

        {/* ======================================================== */}
        {/* MAIN BODY: STAGE / PREVIEW + OPTIONAL DYNAMIC EDITOR     */}
        {/* ======================================================== */}
        <div className="flex-1 flex overflow-hidden">
          {/* LEFT: PHOTOREALISTIC PRESENTATION STAGE */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-8 flex items-start justify-center bg-[#2B231D] relative">
            {/* Wooden Counter Background Pattern Simulation */}
            <div
              className="absolute inset-0 opacity-40 pointer-events-none"
              style={{
                backgroundImage:
                  'radial-gradient(#4a3828 15%, transparent 16%), radial-gradient(#382a1d 15%, transparent 16%)',
                backgroundSize: '40px 40px',
                backgroundPosition: '0 0, 20px 20px',
              }}
            />

            {/* Soft supermarket warm twilight lighting glow */}
            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-3/4 h-64 bg-radial from-amber-600/15 via-red-900/10 to-transparent blur-3xl pointer-events-none" />

            <div className="relative z-10 w-full flex flex-col items-center">
              {/* DUAL DISPLAY (1:1 matching reference with Left: Receipt, Right: Bookmark) */}
              {activeTab === 'both' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8 max-w-4xl w-full justify-items-center">
                  {/* Left: Main POS Receipt */}
                  <div className="w-full flex flex-col items-center">
                    <div className="text-[11px] font-bold text-amber-300 uppercase tracking-widest mb-2 flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                      <span>Fiskal Savdo Cheki (80mm)</span>
                    </div>
                    <SaharReceiptDocument
                      data={receiptData}
                      mode="receipt"
                      showControls={false}
                    />
                  </div>

                  {/* Right: Promotional Bookmark / Voucher Card */}
                  <div className="w-full flex flex-col items-center">
                    <div className="text-[11px] font-bold text-amber-300 uppercase tracking-widest mb-2 flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-amber-400" />
                      <span>Mijoz Xatcho‘pi / Kupon</span>
                    </div>
                    <SaharReceiptDocument
                      data={receiptData}
                      mode="bookmark"
                      showControls={false}
                    />
                  </div>
                </div>
              ) : (
                /* SINGLE VIEW (Receipt, Bookmark, or Thermal B&W) */
                <SaharReceiptDocument
                  data={receiptData}
                  mode={activeTab}
                  showControls={false}
                />
              )}
            </div>
          </div>

          {/* RIGHT: DYNAMIC TEMPLATE EDITOR DRAWER */}
          {showEditor && (
            <div className="w-80 sm:w-96 bg-stone-950 border-l border-stone-800 p-4 overflow-y-auto space-y-4 shrink-0 text-xs text-stone-300">
              <div className="flex items-center justify-between pb-2 border-b border-stone-800">
                <span className="font-heading font-black text-sm text-white uppercase tracking-tight flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-amber-400" />
                  <span>Dinamik Ma'lumotlar</span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowEditor(false)}
                  className="text-stone-400 hover:text-white"
                >
                  ✕
                </button>
              </div>

              {/* Store & Address */}
              <div className="space-y-2">
                <label className="font-bold text-stone-200">Do‘kon nomi:</label>
                <input
                  type="text"
                  value={receiptData.storeName || ''}
                  onChange={(e) => setReceiptData({ ...receiptData, storeName: e.target.value })}
                  className="w-full bg-stone-900 border border-stone-800 rounded-xl px-2.5 py-1.5 text-stone-200"
                />

                <label className="font-bold text-stone-200">Manzil (Do‘kon joylashuvi):</label>
                <textarea
                  rows={2}
                  value={receiptData.storeAddress || ''}
                  onChange={(e) => setReceiptData({ ...receiptData, storeAddress: e.target.value })}
                  className="w-full bg-stone-900 border border-stone-800 rounded-xl px-2.5 py-1.5 text-stone-200"
                />
              </div>

              {/* Receipt Meta */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-stone-200">Sana:</label>
                  <input
                    type="text"
                    value={receiptData.date || ''}
                    onChange={(e) => setReceiptData({ ...receiptData, date: e.target.value })}
                    className="w-full bg-stone-900 border border-stone-800 rounded-xl px-2 py-1.5 text-stone-200"
                  />
                </div>
                <div>
                  <label className="font-bold text-stone-200">Vaqt:</label>
                  <input
                    type="text"
                    value={receiptData.time || ''}
                    onChange={(e) => setReceiptData({ ...receiptData, time: e.target.value })}
                    className="w-full bg-stone-900 border border-stone-800 rounded-xl px-2 py-1.5 text-stone-200"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-stone-200">Chek №:</label>
                  <input
                    type="text"
                    value={receiptData.receiptNumber || ''}
                    onChange={(e) => setReceiptData({ ...receiptData, receiptNumber: e.target.value })}
                    className="w-full bg-stone-900 border border-stone-800 rounded-xl px-2 py-1.5 text-stone-200 font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-stone-200">Kassir:</label>
                  <input
                    type="text"
                    value={receiptData.cashier || ''}
                    onChange={(e) => setReceiptData({ ...receiptData, cashier: e.target.value })}
                    className="w-full bg-stone-900 border border-stone-800 rounded-xl px-2 py-1.5 text-stone-200"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-bold text-stone-200">Mijoz:</label>
                <input
                  type="text"
                  value={receiptData.customer || ''}
                  onChange={(e) => setReceiptData({ ...receiptData, customer: e.target.value })}
                  className="w-full bg-stone-900 border border-stone-800 rounded-xl px-2.5 py-1.5 text-stone-200"
                />
              </div>

              {/* Items Management */}
              <div className="space-y-2 pt-2 border-t border-stone-800">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-stone-200">Mahsulotlar ro‘yxati:</span>
                  <button
                    type="button"
                    onClick={handleAddItem}
                    className="flex items-center gap-1 px-2 py-1 bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold text-[10px]"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Qo‘shish</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {(receiptData.items || []).map((it, idx) => (
                    <div key={it.id || idx} className="p-2 bg-stone-900 rounded-xl border border-stone-800 space-y-1.5">
                      <div className="flex items-center justify-between gap-1">
                        <input
                          type="text"
                          value={it.productName}
                          onChange={(e) => handleUpdateItem(idx, 'productName', e.target.value)}
                          className="flex-1 bg-stone-950 border border-stone-800 rounded-lg px-2 py-1 text-xs text-white"
                        />
                        <button
                          type="button"
                          onClick={() => handleDeleteItem(idx)}
                          className="p-1 text-stone-500 hover:text-red-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-1 text-[11px]">
                        <div>
                          <span className="text-[10px] text-stone-500">Soni:</span>
                          <input
                            type="number"
                            min="1"
                            value={it.quantity}
                            onChange={(e) => handleUpdateItem(idx, 'quantity', Number(e.target.value))}
                            className="w-full bg-stone-950 border border-stone-800 rounded px-1.5 py-0.5 text-center text-white"
                          />
                        </div>
                        <div>
                          <span className="text-[10px] text-stone-500">Narxi:</span>
                          <input
                            type="number"
                            step="500"
                            value={it.price}
                            onChange={(e) => handleUpdateItem(idx, 'price', Number(e.target.value))}
                            className="w-full bg-stone-950 border border-stone-800 rounded px-1.5 py-0.5 text-right text-white"
                          />
                        </div>
                        <div>
                          <span className="text-[10px] text-stone-500">Summa:</span>
                          <div className="font-mono font-bold text-amber-400 py-0.5 text-right">
                            {it.total.toLocaleString()}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Cashback & Socials */}
              <div className="space-y-2 pt-2 border-t border-stone-800">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="font-bold text-stone-200">Hisoblangan keshbek:</label>
                    <input
                      type="number"
                      value={receiptData.cashbackEarned || 0}
                      onChange={(e) => setReceiptData({ ...receiptData, cashbackEarned: Number(e.target.value) })}
                      className="w-full bg-stone-900 border border-stone-800 rounded-xl px-2 py-1.5 text-stone-200 font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-stone-200">To‘lov usuli:</label>
                    <select
                      value={receiptData.paymentMethod || 'Naqd'}
                      onChange={(e) => setReceiptData({ ...receiptData, paymentMethod: e.target.value })}
                      className="w-full bg-stone-900 border border-stone-800 rounded-xl px-2 py-1.5 text-stone-200"
                    >
                      <option value="Naqd">Naqd</option>
                      <option value="Plastik karta">Plastik karta</option>
                      <option value="Click">Click</option>
                      <option value="Payme">Payme</option>
                      <option value="Aralash">Aralash</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="font-bold text-stone-200">Telegram bot:</label>
                    <input
                      type="text"
                      value={receiptData.telegramBot || ''}
                      onChange={(e) => setReceiptData({ ...receiptData, telegramBot: e.target.value })}
                      className="w-full bg-stone-900 border border-stone-800 rounded-xl px-2 py-1.5 text-stone-200 font-mono text-[11px]"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-stone-200">Instagram:</label>
                    <input
                      type="text"
                      value={receiptData.instagram || ''}
                      onChange={(e) => setReceiptData({ ...receiptData, instagram: e.target.value })}
                      className="w-full bg-stone-900 border border-stone-800 rounded-xl px-2 py-1.5 text-stone-200 font-mono text-[11px]"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* RECEIPT SHARE / TRANSFER MODAL */}
      {showShareModal && (
        <ReceiptShareTransferModal
          isOpen={showShareModal}
          onClose={() => setShowShareModal(false)}
          sale={{
            receiptNumber: receiptData.receiptNumber || 'POS-0001',
            createdAt: `${receiptData.date}T${receiptData.time}`,
            branch: receiptData.storeName,
            cashierName: receiptData.cashier,
            customerName: receiptData.customer,
            customerPhone: receiptData.customerPhone,
            items: (receiptData.items || []).map((it) => ({
              productName: it.productName,
              quantity: it.quantity,
              price: it.price,
              total: it.total,
            })),
            totalAmount: receiptData.totalAmount,
            cashbackEarned: receiptData.cashbackEarned || 0,
            cashbackRedeemed: receiptData.cashbackRedeemed || 0,
            netPaidAmount: receiptData.netPaidAmount || receiptData.totalAmount,
            paymentMethod: receiptData.paymentMethod === 'Naqd' ? 'CASH' : 'CARD',
          }}
        />
      )}
    </div>
  );
};
