import React, { useState, useEffect } from 'react';
import {
  Printer,
  Plus,
  Trash2,
  Edit3,
  Wifi,
  WifiOff,
  RefreshCw,
  Play,
  CheckCircle2,
  AlertCircle,
  Server,
  FileText,
  Check,
  X,
  Clock,
  RotateCcw,
  Sliders,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Info,
  ShieldAlert,
} from 'lucide-react';
import { db } from '../../services/database';
import { printingService } from '../../services/printingService';
import {
  PosPrinter,
  PosPrintJob,
  PrintSettings,
  PosPrinterType,
  PosPrinterConnectionType,
  PosPaperWidth,
  PrinterErrorCode,
} from '../../types';
import { PremiumReceiptModal } from './pos/PremiumReceiptModal';
import { authService } from '../../services/authService';
import { SwipeToDelete } from '../common/SwipeToDelete';

interface AdminPrinterSettingsCardProps {
  showToast?: (msg: string, type?: 'success' | 'warning' | 'info') => void;
}

export const AdminPrinterSettingsCard: React.FC<AdminPrinterSettingsCardProps> = ({
  showToast,
}) => {
  const [printers, setPrinters] = useState<PosPrinter[]>([]);
  const [printJobs, setPrintJobs] = useState<PosPrintJob[]>([]);
  const [printSettings, setPrintSettings] = useState<PrintSettings>(() =>
    db.getPrintSettings()
  );

  const [isLoading, setIsLoading] = useState(false);
  const [testingPrinterId, setTestingPrinterId] = useState<string | null>(null);
  const [pingingPrinterId, setPingingPrinterId] = useState<string | null>(null);
  const [retryingJobId, setRetryingJobId] = useState<string | null>(null);

  // Diagnostic Modal State (Root Cause Explanation)
  const [diagnosticModal, setDiagnosticModal] = useState<{
    isOpen: boolean;
    printerName: string;
    errorCode?: PrinterErrorCode;
    error: string;
    rootCause?: string;
    resolution?: string;
  } | null>(null);

  const [showSetupGuide, setShowSetupGuide] = useState(false);

  // Add / Edit Modal state
  const [showPrinterModal, setShowPrinterModal] = useState(false);
  const [editingPrinter, setEditingPrinter] = useState<PosPrinter | null>(null);
  const [formName, setFormName] = useState('');
  const [formModel, setFormModel] = useState('Xprinter XP-N160II');
  const [formType, setFormType] = useState<PosPrinterType>('receipt');
  const [formConnectionType, setFormConnectionType] = useState<PosPrinterConnectionType>('lan');
  const [formIp, setFormIp] = useState('192.168.1.200');
  const [formPort, setFormPort] = useState(9100);
  const [formBridgeUrl, setFormBridgeUrl] = useState('http://127.0.0.1:9191');
  const [formPaperWidth, setFormPaperWidth] = useState<PosPaperWidth>('80mm');
  const [formIsDefault, setFormIsDefault] = useState(false);

  // Collapsible jobs list
  const [showJobHistory, setShowJobHistory] = useState(false);
  const [showBridgeDocs, setShowBridgeDocs] = useState(false);
  const [showReceiptStudio, setShowReceiptStudio] = useState(false);

  const notify = (msg: string, type: 'success' | 'warning' | 'info' | 'error' = 'info') => {
    if (showToast) {
      showToast(msg, type === 'error' ? 'warning' : type);
    } else {
      console.log(`[Printer Toast ${type.toUpperCase()}] ${msg}`);
    }
  };

  const loadData = () => {
    setPrinters(db.getPrinters());
    setPrintJobs(db.getPosPrintJobs(20));
    setPrintSettings(db.getPrintSettings());
  };

  useEffect(() => {
    loadData();
  }, []);

  // Open modal for new printer
  const handleOpenAdd = () => {
    setEditingPrinter(null);
    setFormName('Xprinter Kassa №1');
    setFormModel('Xprinter XP-N160II');
    setFormType('receipt');
    setFormConnectionType('lan');
    setFormIp('192.168.1.200');
    setFormPort(9100);
    setFormBridgeUrl('http://127.0.0.1:9191');
    setFormPaperWidth('80mm');
    setFormIsDefault(printers.length === 0);
    setShowPrinterModal(true);
  };

  // Open modal for editing
  const handleOpenEdit = (p: PosPrinter) => {
    setEditingPrinter(p);
    setFormName(p.name);
    setFormModel(p.model);
    setFormType(p.type);
    setFormConnectionType(p.connectionType);
    setFormIp(p.ip || '192.168.1.200');
    setFormPort(p.port || 9100);
    setFormBridgeUrl(p.bridgeUrl || 'http://127.0.0.1:9191');
    setFormPaperWidth(p.paperWidth);
    setFormIsDefault(p.isDefault);
    setShowPrinterModal(true);
  };

  // Save printer
  const handleSavePrinter = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) {
      notify('Printer nomini kiriting', 'error');
      return;
    }

    try {
      const saved = db.savePrinter({
        id: editingPrinter?.id,
        name: formName.trim(),
        model: formModel.trim(),
        type: formType,
        connectionType: formConnectionType,
        ip: formIp.trim(),
        port: Number(formPort) || 9100,
        bridgeUrl: formBridgeUrl.trim(),
        paperWidth: formPaperWidth,
        isDefault: formIsDefault,
      });

      notify(
        editingPrinter
          ? `Printer muvaffaqiyatli tahrirlandi: ${saved.name}`
          : `Yangi printer qo‘shildi: ${saved.name}`,
        'success'
      );
      setShowPrinterModal(false);
      loadData();
    } catch (err: any) {
      notify(err.message || 'Printerni saqlashda xatolik', 'error');
    }
  };

  // Delete printer (persisted on server + local state)
  const deletePrinterViaApi = async (id: string, name: string) => {
    const res = await fetch(`/api/printing/printers/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: authService.getAdminAuthHeaders(),
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Printerni o‘chirishda xatolik yuz berdi');
    }
    db.deletePrinter(id);
    notify(`Printer o‘chirildi: ${name}`, 'info');
    loadData();
  };

  const handleDeletePrinter = async (id: string, name: string) => {
    if (confirm(`Rostdan ham "${name}" printerni o‘chirmoqchimisiz?`)) {
      try {
        await deletePrinterViaApi(id, name);
      } catch (err: any) {
        notify(err?.message || 'Printerni o‘chirishda xatolik', 'error');
      }
    }
  };

  // Test Print (Strict verification and root-cause diagnostics)
  const handleTestPrint = async (printer: PosPrinter) => {
    setTestingPrinterId(printer.id);
    try {
      const res = await printingService.testPrint(printer.id);
      if (res.success) {
        notify(`✅ Test cheki muvaffaqiyatli chop etildi: ${printer.name}`, 'success');
      } else {
        setDiagnosticModal({
          isOpen: true,
          printerName: printer.name,
          errorCode: res.errorCode || 'UNKNOWN_ERROR',
          error: res.error || 'Printerning ulanishida xatolik',
          rootCause: res.rootCause,
          resolution: res.resolution,
        });
      }
    } catch (err: any) {
      setDiagnosticModal({
        isOpen: true,
        printerName: printer.name,
        errorCode: 'UNKNOWN_ERROR',
        error: err.message || 'Test chekida kutilmagan xatolik yuz berdi',
      });
    } finally {
      setTestingPrinterId(null);
      loadData();
    }
  };

  // Ping Printer (Genuine communication test)
  const handlePingPrinter = async (printer: PosPrinter) => {
    setPingingPrinterId(printer.id);
    try {
      const res = await printingService.pingPrinter(printer.id);
      if (res.online) {
        notify(`✅ Printer faol! Kechikish: ${res.latencyMs || 0}ms`, 'success');
      } else {
        setDiagnosticModal({
          isOpen: true,
          printerName: printer.name,
          errorCode: res.errorCode || 'PRINTER_NOT_CONNECTED',
          error: res.error || 'Printer bilan aloqa yo‘q (offline)',
        });
      }
    } catch (err: any) {
      notify(err.message || 'Ulanishni tekshirishda xatolik', 'error');
    } finally {
      setPingingPrinterId(null);
      loadData();
    }
  };

  // Retry failed print job
  const handleRetryJob = async (jobId: string) => {
    setRetryingJobId(jobId);
    try {
      const res = await printingService.retryJob(jobId);
      if (res.success) {
        notify('Chop etish qayta yuborildi!', 'success');
      } else {
        notify(res.error || 'Qayta urinishda xatolik', 'error');
      }
    } catch (err: any) {
      notify(err.message || 'Xatolik yuz berdi', 'error');
    } finally {
      setRetryingJobId(null);
      loadData();
    }
  };

  // Toggle Auto-Print on Checkout
  const handleToggleAutoPrint = (enabled: boolean) => {
    const updated = db.updatePrintSettings({ autoPrintOnCheckout: enabled });
    setPrintSettings(updated);
    notify(
      enabled
        ? 'POS kassada har bir xariddan so‘ng avtomatik chek chop etish YOQILDI'
        : 'Avtomatik chek chop etish O‘CHIRILDI',
      'info'
    );
  };

  return (
    <div className="bg-white dark:bg-zinc-900 p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-100 dark:border-zinc-800 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 bg-red-500/10 text-red-600 rounded-xl">
            <Printer className="w-5 h-5" />
          </div>
          <div>
            <h4 className="font-extrabold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              Xprinter & POS Termal Printer Integratsiyasi
              <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 border border-emerald-200/50">
                ESC/POS Tayyor
              </span>
            </h4>
            <p className="text-xs text-zinc-500">
              Kassa cheklari va tovar narx yorliqlarini to‘g‘ridan-to‘g‘ri Xprinter termal printeridan chop etish.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-auto flex-wrap">
          <button
            type="button"
            onClick={() => setShowSetupGuide(true)}
            className="px-3 py-2 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
          >
            <HelpCircle className="w-4 h-4 text-blue-600" />
            <span>XP-365B Bluetooth Sozlash</span>
          </button>
          <button
            type="button"
            onClick={() => setShowReceiptStudio(true)}
            className="px-3 py-2 bg-gradient-to-r from-red-600 to-rose-700 hover:from-red-700 hover:to-rose-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            <span>Chek Dizayni (1:1 POS)</span>
          </button>
          <button
            type="button"
            onClick={loadData}
            title="Yangilash"
            className="p-2 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 rounded-xl text-xs transition-all"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleOpenAdd}
            className="px-3 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>Printer qo‘shish</span>
          </button>
        </div>
      </div>

      {/* Quick Settings & Auto-print bar */}
      <div className="bg-zinc-50 dark:bg-zinc-800/60 p-3.5 rounded-xl border border-zinc-200/80 dark:border-zinc-700/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <span className="text-xs font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
            <Sliders className="w-3.5 h-3.5 text-red-600" />
            <span>Kassada avtomatik chek chop etish</span>
          </span>
          <p className="text-[11px] text-zinc-500">
            Kassir xaridni yakunlagan zahoti standart Xprinter chekni darhol chop etadi
          </p>
        </div>

        <label className="relative inline-flex items-center cursor-pointer">
          <input
            type="checkbox"
            checked={printSettings.autoPrintOnCheckout}
            onChange={(e) => handleToggleAutoPrint(e.target.checked)}
            className="sr-only peer"
          />
          <div className="w-11 h-6 bg-zinc-300 peer-focus:outline-none rounded-full peer dark:bg-zinc-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-red-600"></div>
        </label>
      </div>

      {/* Printers List */}
      <div className="space-y-3">
        <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider flex items-center justify-between">
          <span>Ulangan Xprinter Qurilmalari ({printers.length})</span>
          <span className="text-[10px] text-zinc-400 font-normal">
            LAN (TCP Port 9100) yoki Local Print Bridge (Port 9191)
          </span>
        </div>

        {printers.length === 0 ? (
          <div className="text-center py-8 bg-zinc-50 dark:bg-zinc-800/40 rounded-2xl border border-dashed border-zinc-200 dark:border-zinc-700 space-y-2">
            <Printer className="w-8 h-8 text-zinc-300 mx-auto" />
            <p className="text-xs text-zinc-500 font-medium">Hozircha hech qanday printer qo‘shilmagan.</p>
            <button
              type="button"
              onClick={handleOpenAdd}
              className="text-xs text-red-600 font-bold hover:underline"
            >
              Birinchi printerni qo‘shing →
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {printers.map((p) => {
              const isPinging = pingingPrinterId === p.id;
              const isTesting = testingPrinterId === p.id;

              return (
                <SwipeToDelete
                  key={p.id}
                  itemId={p.id}
                  scope="admin-printers"
                  confirmRequired
                  confirmTitle="Printerni o‘chirish"
                  confirmMessage={`"${p.name}" printerini tizimdan o‘chirmoqchimisiz?`}
                  deleteLabel="O‘chirish"
                  successMessage="Printer o‘chirildi"
                  roundedClassName="rounded-2xl"
                  onDelete={() => deletePrinterViaApi(p.id, p.name)}
                >
                <div
                  className={`p-4 rounded-2xl border transition-all ${
                    p.isDefault
                      ? 'border-red-500/40 bg-linear-to-br from-red-50/20 to-transparent dark:from-red-950/10'
                      : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900'
                  } space-y-3 shadow-xs`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-extrabold text-sm text-zinc-900 dark:text-zinc-100">
                          {p.name}
                        </span>
                        {p.isDefault && (
                          <span className="text-[10px] bg-red-600 text-white px-2 py-0.2 rounded-md font-black">
                            ASOSIY (DEFAULT)
                          </span>
                        )}
                        <span className="text-[10px] px-2 py-0.2 rounded-md font-bold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
                          {p.type === 'receipt'
                            ? 'Xarid cheki'
                            : p.type === 'label'
                            ? 'Narx yorlig‘i'
                            : 'Oshxona/Boshqa'}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-500 font-mono">
                        {p.model} • {p.paperWidth}
                      </p>
                    </div>

                    {/* Status Badge */}
                    <div className="flex flex-col items-end gap-1">
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-black px-2.5 py-0.5 rounded-full border ${
                          p.status === 'online'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800'
                            : 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-400 dark:border-red-800'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            p.status === 'online' ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'
                          }`}
                        />
                        <span>{p.status === 'online' ? 'CONNECTED' : 'OFFLINE'}</span>
                      </span>
                    </div>
                  </div>

                  {/* Real-time root-cause diagnostic alert if offline */}
                  {p.status === 'offline' && (p.lastError || p.lastErrorCode) && (
                    <div className="text-[10px] bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 p-2 rounded-xl border border-amber-200/50 flex items-start gap-1.5 leading-snug">
                      <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                      <div className="flex-1">
                        <span className="font-bold block">
                          {p.lastErrorCode === 'BLUETOOTH_UNAVAILABLE'
                            ? 'Bluetooth cheklovi (iOS WebView)'
                            : p.lastErrorCode === 'PRINTER_BRIDGE_UNAVAILABLE'
                            ? 'Printer bridge javob bermadi'
                            : p.lastErrorCode === 'PRINTER_NOT_CONNECTED'
                            ? 'Printer ulanmagan'
                            : 'Aloqa o‘rnatilmadi'}
                        </span>
                        <span className="opacity-90">{p.lastError || 'Aloqa testi o‘tkazilmagan'}</span>
                      </div>
                    </div>
                  )}

                  {/* Connection Details */}
                  <div className="text-xs space-y-1 bg-zinc-50 dark:bg-zinc-800/50 p-2.5 rounded-xl border border-zinc-200/60 dark:border-zinc-700/60 text-zinc-600 dark:text-zinc-300 font-mono text-[11px]">
                    <div className="flex justify-between items-center">
                      <span className="text-zinc-400 font-sans">Ulanish turi:</span>
                      <span className="font-bold uppercase font-sans">{p.connectionType}</span>
                    </div>
                    {p.connectionType === 'lan' ? (
                      <div className="flex justify-between items-center">
                        <span className="text-zinc-400 font-sans">Tarmoq IP:</span>
                        <span className="font-bold text-zinc-900 dark:text-zinc-100">
                          {p.ip}:{p.port || 9100}
                        </span>
                      </div>
                    ) : (
                      <div className="flex justify-between items-center">
                        <span className="text-zinc-400 font-sans">Bridge URL:</span>
                        <span className="font-bold text-zinc-900 dark:text-zinc-100 truncate max-w-[180px]">
                          {p.bridgeUrl || 'http://127.0.0.1:9191'}
                        </span>
                      </div>
                    )}
                    {(p.lastChecked || p.lastPingAt) && (
                      <div className="flex justify-between items-center text-[10px] text-zinc-400 pt-1 border-t border-zinc-200/50 dark:border-zinc-700/50">
                        <span className="font-sans">Oxirgi tekshiruv:</span>
                        <span>{new Date(p.lastChecked || p.lastPingAt || '').toLocaleTimeString()}</span>
                      </div>
                    )}
                  </div>

                  {/* Action Buttons */}
                  <div className="flex items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      disabled={isPinging}
                      onClick={() => handlePingPrinter(p)}
                      title="Ulanishni tekshirish (Ping)"
                      className="flex-1 py-1.5 px-2 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 transition-all"
                    >
                      <Wifi className={`w-3 h-3 ${isPinging ? 'animate-spin' : ''}`} />
                      <span>{isPinging ? 'Kutilmoqda...' : 'Tekshirish'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isTesting}
                      onClick={() => handleTestPrint(p)}
                      title="Test chekini chiqarish"
                      className="flex-1 py-1.5 px-2 bg-red-600/10 hover:bg-red-600/20 text-red-600 dark:text-red-400 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 transition-all"
                    >
                      <Play className={`w-3 h-3 ${isTesting ? 'animate-spin' : ''}`} />
                      <span>{isTesting ? 'Yuborilmoqda...' : 'Test Chek'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleOpenEdit(p)}
                      title="Tahrirlash"
                      className="p-1.5 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 rounded-xl transition-all"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeletePrinter(p.id, p.name)}
                      title="O‘chirish"
                      className="p-1.5 bg-zinc-100 hover:bg-red-100 dark:bg-zinc-800 text-zinc-400 hover:text-red-600 rounded-xl transition-all"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                </SwipeToDelete>
              );
            })}
          </div>
        )}
      </div>

      {/* Local Print Bridge instructions banner */}
      <div className="border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 bg-zinc-50 dark:bg-zinc-900/50 space-y-2">
        <button
          type="button"
          onClick={() => setShowBridgeDocs(!showBridgeDocs)}
          className="w-full flex items-center justify-between text-left text-xs font-bold text-zinc-800 dark:text-zinc-200"
        >
          <span className="flex items-center gap-2">
            <Server className="w-4 h-4 text-red-600" />
            <span>Kassir kompyuterida USB / Local Xprinter drayverini ulash (Local Print Bridge)</span>
          </span>
          {showBridgeDocs ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {showBridgeDocs && (
          <div className="text-xs text-zinc-600 dark:text-zinc-400 space-y-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
            <p>
              Agar printeringiz LAN orqali emas, balki to‘g‘ridan-to‘g‘ri USB kabeli orqali kassir kompyuteriga ulangan bo‘lsa:
            </p>
            <ol className="list-decimal pl-4 space-y-1 text-[11px] font-medium">
              <li>
                Loyihaning <code>public/sahar-print-bridge.js</code> faylini kassir kompyuteriga yuklab oling.
              </li>
              <li>
                Terminalda ishga tushiring:{' '}
                <code className="bg-zinc-200 dark:bg-zinc-800 px-1.5 py-0.5 rounded font-mono text-red-600">
                  node sahar-print-bridge.js
                </code>
              </li>
              <li>
                Ushbu servis avtomatik ravishda <code>http://127.0.0.1:9191</code> portida ishlaydi va tizimdan yuborilgan barcha ESC/POS buyruqlarini USB printerga uzatadi.
              </li>
            </ol>
          </div>
        )}
      </div>

      {/* Print Jobs History (Collapsible) */}
      <div className="border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 bg-white dark:bg-zinc-900 space-y-3">
        <button
          type="button"
          onClick={() => setShowJobHistory(!showJobHistory)}
          className="w-full flex items-center justify-between text-left text-xs font-bold text-zinc-800 dark:text-zinc-200"
        >
          <span className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-zinc-400" />
            <span>Oxirgi chop etish vazifalari jurnali ({printJobs.length})</span>
          </span>
          {showJobHistory ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {showJobHistory && (
          <div className="overflow-x-auto pt-2">
            {printJobs.length === 0 ? (
              <p className="text-xs text-zinc-400 py-3 text-center">Hali chop etish vazifalari mavjud emas.</p>
            ) : (
              <table className="w-full text-[11px] text-left">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-400 uppercase font-bold text-[10px]">
                    <th className="pb-2">Vaqt</th>
                    <th className="pb-2">Printer</th>
                    <th className="pb-2">Turi</th>
                    <th className="pb-2">Tafsilot</th>
                    <th className="pb-2">Holati</th>
                    <th className="pb-2 text-right">Amal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {printJobs.map((j) => (
                    <tr key={j.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                      <td className="py-2 text-zinc-500 font-mono text-[10px]">
                        {new Date(j.createdAt).toLocaleTimeString()}
                      </td>
                      <td className="py-2 font-bold text-zinc-800 dark:text-zinc-200">
                        {j.printerName}
                      </td>
                      <td className="py-2 capitalize text-zinc-500">{j.entityType}</td>
                      <td className="py-2 text-zinc-600 dark:text-zinc-300 max-w-[200px] truncate">
                        {j.payloadSummary || j.id}
                      </td>
                      <td className="py-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase ${
                            j.status === 'PRINTED'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : j.status === 'FAILED'
                              ? 'bg-red-50 text-red-700 border border-red-200'
                              : 'bg-amber-50 text-amber-700 border border-amber-200'
                          }`}
                        >
                          {j.status}
                        </span>
                      </td>
                      <td className="py-2 text-right">
                        {j.status === 'FAILED' && (
                          <button
                            type="button"
                            disabled={retryingJobId === j.id}
                            onClick={() => handleRetryJob(j.id)}
                            className="px-2 py-1 bg-red-50 hover:bg-red-100 text-red-700 rounded-lg font-bold text-[10px] inline-flex items-center gap-1"
                          >
                            <RotateCcw className={`w-3 h-3 ${retryingJobId === j.id ? 'animate-spin' : ''}`} />
                            <span>Qayta urinish</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>

      {/* MODAL: ADD / EDIT PRINTER */}
      {showPrinterModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl w-full max-w-lg p-6 shadow-2xl border border-zinc-200 dark:border-zinc-800 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center pb-3 border-b border-zinc-100 dark:border-zinc-800">
              <h3 className="font-heading font-black text-base text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <Printer className="w-5 h-5 text-red-600" />
                <span>{editingPrinter ? 'Printerni Tahrirlash' : 'Yangi Xprinter Qo‘shish'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowPrinterModal(false)}
                className="w-7 h-7 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-500 hover:text-zinc-900"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSavePrinter} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                  Printer Nomi *
                </label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Masalan: Kassa №1 (XP-N160II)"
                  className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl font-medium focus:ring-2 focus:ring-red-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                    Printer Modeli *
                  </label>
                  <input
                    type="text"
                    required
                    value={formModel}
                    onChange={(e) => setFormModel(e.target.value)}
                    placeholder="Xprinter XP-N160II / XP-365B"
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl font-medium focus:ring-2 focus:ring-red-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                    Printer Vazifasi
                  </label>
                  <select
                    value={formType}
                    onChange={(e) => setFormType(e.target.value as any)}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl font-medium focus:ring-2 focus:ring-red-500 focus:outline-none"
                  >
                    <option value="receipt">Xarid Cheki (Receipt)</option>
                    <option value="label">Narx Yorlig‘i (Price Label)</option>
                    <option value="kitchen">Oshxona / Boshqa</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                    Ulanish Turi
                  </label>
                  <select
                    value={formConnectionType}
                    onChange={(e) => setFormConnectionType(e.target.value as any)}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl font-medium focus:ring-2 focus:ring-red-500 focus:outline-none"
                  >
                    <option value="bridge">Sahar Print Bridge (Local/Mac Agenti - Port 9191)</option>
                    <option value="native_bridge">Native JS Bridge (iOS/Android Native Wrapper)</option>
                    <option value="bluetooth">Bluetooth (Web Bluetooth / BLE)</option>
                    <option value="lan">LAN (Ethernet/Wi-Fi Socket)</option>
                    <option value="usb">USB (Local Bridge orqali)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                    Qog‘oz Eni
                  </label>
                  <select
                    value={formPaperWidth}
                    onChange={(e) => setFormPaperWidth(e.target.value as any)}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl font-medium focus:ring-2 focus:ring-red-500 focus:outline-none"
                  >
                    <option value="80mm">80 mm (Standart POS Kassa / XP-365B)</option>
                    <option value="58mm">58 mm (Kichik Kassa / Label)</option>
                  </select>
                </div>
              </div>

              {formConnectionType === 'lan' ? (
                <div className="grid grid-cols-3 gap-3 bg-zinc-50 dark:bg-zinc-800/40 p-3 rounded-2xl border border-zinc-200/60 dark:border-zinc-700/60">
                  <div className="col-span-2">
                    <label className="block font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                      Printer IP Manzili *
                    </label>
                    <input
                      type="text"
                      required
                      value={formIp}
                      onChange={(e) => setFormIp(e.target.value)}
                      placeholder="192.168.1.200"
                      className="w-full px-3 py-2 bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl font-mono text-xs focus:ring-2 focus:ring-red-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                      TCP Port
                    </label>
                    <input
                      type="number"
                      required
                      value={formPort}
                      onChange={(e) => setFormPort(Number(e.target.value))}
                      placeholder="9100"
                      className="w-full px-3 py-2 bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl font-mono text-xs focus:ring-2 focus:ring-red-500 focus:outline-none"
                    />
                  </div>
                </div>
              ) : (
                <div className="bg-zinc-50 dark:bg-zinc-800/40 p-3 rounded-2xl border border-zinc-200/60 dark:border-zinc-700/60">
                  <label className="block font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                    Local Print Bridge Manzili *
                  </label>
                  <input
                    type="text"
                    required
                    value={formBridgeUrl}
                    onChange={(e) => setFormBridgeUrl(e.target.value)}
                    placeholder="http://127.0.0.1:9191"
                    className="w-full px-3 py-2 bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl font-mono text-xs focus:ring-2 focus:ring-red-500 focus:outline-none"
                  />
                  <p className="text-[10px] text-zinc-400 mt-1">
                    Kassir kompyuterida ishlayotgan <code>sahar-print-bridge.js</code> servisi manzili.
                  </p>
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="formIsDefault"
                  checked={formIsDefault}
                  onChange={(e) => setFormIsDefault(e.target.checked)}
                  className="rounded text-red-600 focus:ring-red-500 w-4 h-4"
                />
                <label
                  htmlFor="formIsDefault"
                  className="font-bold text-zinc-800 dark:text-zinc-200 cursor-pointer"
                >
                  Ushbu printerni asosiy (default) qilib belgilash
                </label>
              </div>

              <div className="flex gap-2 pt-3 border-t border-zinc-100 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => setShowPrinterModal(false)}
                  className="flex-1 py-2.5 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 rounded-xl font-bold transition-all"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl font-bold shadow-md shadow-red-500/20 transition-all"
                >
                  {editingPrinter ? 'O‘zgarishlarni Saqlash' : 'Printerni Qo‘shish'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* 5. Premium Receipt Studio Modal */}
      <PremiumReceiptModal
        isOpen={showReceiptStudio}
        onClose={() => setShowReceiptStudio(false)}
      />

      {/* 6. Root-Cause Diagnostic Modal */}
      {diagnosticModal?.isOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl max-w-lg w-full border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden animate-in fade-in zoom-in duration-200">
            {/* Header */}
            <div className="bg-gradient-to-r from-red-600 to-rose-700 p-4 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-white" />
                <h3 className="font-extrabold text-sm">Printer Aloqa Diagnozi</h3>
              </div>
              <button
                type="button"
                onClick={() => setDiagnosticModal(null)}
                className="w-7 h-7 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center text-white text-xs font-bold transition-all cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              {/* Error code badge */}
              <div className="flex items-center justify-between">
                <span className="text-zinc-500 font-bold">Aniqlangan Muammo:</span>
                <span className="px-2.5 py-1 rounded-full text-[11px] font-black uppercase tracking-wide bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-400 border border-red-200 dark:border-red-800">
                  {diagnosticModal.errorCode === 'BLUETOOTH_UNAVAILABLE'
                    ? 'Bluetooth Unavailable'
                    : diagnosticModal.errorCode === 'PRINTER_BRIDGE_UNAVAILABLE'
                    ? 'Printer Bridge Unavailable'
                    : diagnosticModal.errorCode === 'PRINTER_NOT_CONNECTED'
                    ? 'Printer Not Connected'
                    : diagnosticModal.errorCode === 'PRINTER_BUSY'
                    ? 'Printer Busy'
                    : diagnosticModal.errorCode === 'UNSUPPORTED_TRANSPORT'
                    ? 'Unsupported Transport'
                    : 'Ulanish Xatosi'}
                </span>
              </div>

              {/* Root Cause Card */}
              <div className="p-3.5 bg-amber-50 dark:bg-amber-950/30 rounded-xl border border-amber-200 dark:border-amber-900/50 space-y-1.5">
                <div className="font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Haqiqiy Sabab (Root Cause):</span>
                </div>
                <p className="text-amber-800 dark:text-amber-300 leading-relaxed text-[11px]">
                  {diagnosticModal.rootCause || diagnosticModal.error}
                </p>
              </div>

              {/* iPhone specific explanation */}
              <div className="p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-xl border border-zinc-200/80 dark:border-zinc-700/80 space-y-1.5 text-[11px]">
                <span className="font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5 text-blue-600" />
                  <span>iPhone Bluetooth Settings haqida:</span>
                </span>
                <p className="text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  iPhone Bluetooth sozlamalarida XP-365B ulangan ko‘rinsa-da, bu faqat operatsion tizim darajasidagi ulanish hisoblanadi. iOS Telegram Mini App (Safari WKWebView) xavfsizlik cheklovlari sababli Bluetooth Classic (SPP) printerlariga veb-sahifa orqali to‘g‘ridan-to‘g‘ri ma‘lumot uzatish imkoniyatini bermaydi.
                </p>
              </div>

              {/* Actionable Resolution */}
              <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 rounded-xl border border-emerald-200 dark:border-emerald-900/50 space-y-1 text-[11px]">
                <span className="font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Tavsiya etilgan Yechim:</span>
                </span>
                <p className="text-emerald-700 dark:text-emerald-400 leading-relaxed">
                  {diagnosticModal.resolution ||
                    'Kassir noutbuki yoki kompyuterida "node sahar-print-bridge.js" servisini ishga tushiring, yoki printerni tarmoq (LAN/Wi-Fi router) ga ulang.'}
                </p>
              </div>

              {/* Action Buttons */}
              <div className="flex gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => setShowSetupGuide(true)}
                  className="flex-1 py-2.5 bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 rounded-xl font-bold transition-all text-center cursor-pointer"
                >
                  Qo‘llanmani ko‘rish
                </button>
                <button
                  type="button"
                  onClick={() => setDiagnosticModal(null)}
                  className="flex-1 py-2.5 bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 rounded-xl font-bold transition-all text-center cursor-pointer"
                >
                  Tushundim
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 7. XP-365B Bluetooth Setup Guide Modal */}
      {showSetupGuide && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl max-w-lg w-full border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden animate-in fade-in zoom-in duration-200">
            <div className="bg-gradient-to-r from-blue-600 to-indigo-700 p-4 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Printer className="w-5 h-5 text-white" />
                <h3 className="font-extrabold text-sm">XP-365B Bluetooth Ulanish Qo‘llanmasi</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowSetupGuide(false)}
                className="w-7 h-7 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center text-white text-xs font-bold transition-all cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs max-h-[80vh] overflow-y-auto">
              <div className="space-y-1">
                <h4 className="font-bold text-zinc-900 dark:text-zinc-100">
                  Nima uchun iPhone Bluetooth ulangan, lekin ilovada "Printer ulanmagan" deydi?
                </h4>
                <p className="text-zinc-600 dark:text-zinc-400 text-[11px] leading-relaxed">
                  Xprinter XP-365B printeri <strong>Bluetooth Classic (SPP 2.0)</strong> protokolida ishlaydi. Apple kompaniyasining xavfsizlik siyosati tufayli iOS Safari va Telegram Mini App (WKWebView) brauzerlari Bluetooth Classic qurilmalariga to‘g‘ridan-to‘g‘ri ma‘lumot yozishiga ruxsat bermaydi.
                </p>
              </div>

              <div className="space-y-2 border-t border-zinc-100 dark:border-zinc-800 pt-3">
                <h4 className="font-bold text-zinc-900 dark:text-zinc-100">
                  SAHAR.UZ da XP-365B dan foydalanishning 3 ta yechimi:
                </h4>

                <div className="p-3 bg-zinc-50 dark:bg-zinc-800/50 rounded-xl border border-zinc-200/70 dark:border-zinc-700/70 space-y-1">
                  <span className="font-bold text-red-600 dark:text-red-400 block">
                    1-Variant: Sahar Print Bridge (Tavsiya etiladi)
                  </span>
                  <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
                    Kassir do‘kondagi kompyuter yoki noutbukda (Mac/Windows) printerga Bluetooth yoki USB orqali ulanadi va <code>sahar-print-bridge.js</code> (port 9191) servisini ishga tushiradi. Mini App dan chek chiqarilganda, u bridge orqali bir zumda XP-365B ga yetkaziladi.
                  </p>
                </div>

                <div className="p-3 bg-zinc-50 dark:bg-zinc-800/50 rounded-xl border border-zinc-200/70 dark:border-zinc-700/70 space-y-1">
                  <span className="font-bold text-blue-600 dark:text-blue-400 block">
                    2-Variant: SAHAR.UZ iOS Native Wrapper
                  </span>
                  <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
                    Agar SAHAR.UZ iOS Native Wrapper ilovasi orqali ochilsa, Mini App <strong>Native JS Bridge</strong> orqali iOS Bluetooth qatlamiga to‘g‘ridan-to‘g‘ri kirish huquqiga ega bo‘ladi va XP-365B ga to‘g‘ridan-to‘g‘ri chek yuboradi.
                  </p>
                </div>

                <div className="p-3 bg-zinc-50 dark:bg-zinc-800/50 rounded-xl border border-zinc-200/70 dark:border-zinc-700/70 space-y-1">
                  <span className="font-bold text-emerald-600 dark:text-emerald-400 block">
                    3-Variant: Wi-Fi / Ethernet Router (LAN)
                  </span>
                  <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
                    XP-365B tarmog‘i routerga ulanganda, barcha telefonlar va POS kassalar TCP port 9100 orqali cheklarni hech qanday cheklovlarsiz chop eta oladi.
                  </p>
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setShowSetupGuide(false)}
                  className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold transition-all text-center cursor-pointer shadow-sm"
                >
                  Yopish
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
