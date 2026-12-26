import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  History,
  RefreshCw,
  Save,
  XCircle,
} from 'lucide-react';
import { saharAiClient, SmartInvoiceLineItem, SmartInvoiceRecord } from '../../services/saharAiClient';
import { useApp } from '../../context/AppContext';

interface SmartInvoiceCardProps {
  invoice: SmartInvoiceRecord;
  canApprove: boolean;
  onUpdated?: (updated: SmartInvoiceRecord) => void;
}

function getInvoiceStatusMeta(status: SmartInvoiceRecord['status']): { label: string; className: string } {
  switch (status) {
    case 'APPROVED_AND_RECEIVED':
      return { label: 'Omborga kirim qilindi', className: 'text-emerald-700 dark:text-emerald-400' };
    case 'DUPLICATE_DETECTED':
      return { label: 'Dublikat aniqlandi', className: 'text-red-600 dark:text-red-400' };
    case 'NEEDS_REVIEW':
      return { label: 'Tekshiruv talab etiladi', className: 'text-amber-600 dark:text-amber-400' };
    case 'PENDING_APPROVAL':
      return { label: 'Tasdiqlashga tayyor', className: 'text-purple-700 dark:text-purple-400' };
    case 'REJECTED':
      return { label: 'Rad etildi', className: 'text-zinc-500 dark:text-zinc-400' };
    default:
      return { label: 'Tahlil qilindi', className: 'text-zinc-600 dark:text-zinc-400' };
  }
}

function getMatchStatusBadge(line: SmartInvoiceLineItem): { label: string; className: string } {
  if (line.validationIssues.length > 0 && (line.lineMathMismatch || line.unitErrors.length > 0)) {
    return { label: 'Xato', className: 'text-red-600 dark:text-red-400' };
  }
  switch (line.matchStatus) {
    case 'EXACT':
      return { label: 'Mos', className: 'text-emerald-700 dark:text-emerald-400' };
    case 'AMBIGUOUS':
      return { label: 'Noaniq', className: 'text-amber-600 dark:text-amber-400' };
    case 'NEW_PRODUCT':
      return { label: 'Yangi', className: 'text-purple-700 dark:text-purple-400' };
    default:
      return { label: 'Xato', className: 'text-red-600 dark:text-red-400' };
  }
}

export const SmartInvoiceCard: React.FC<SmartInvoiceCardProps> = ({
  invoice,
  canApprove,
  onUpdated,
}) => {
  const { showToast } = useApp();
  const [draft, setDraft] = useState<SmartInvoiceRecord>(invoice);
  const [savingDraft, setSavingDraft] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const [dirtyLines, setDirtyLines] = useState<Set<number>>(new Set());
  const [dirtyHeader, setDirtyHeader] = useState(false);

  useEffect(() => {
    setDraft(invoice);
    setDirtyLines(new Set());
    setDirtyHeader(false);
  }, [invoice]);

  const isLocked = draft.status === 'APPROVED_AND_RECEIVED' || draft.status === 'REJECTED';
  const statusMeta = getInvoiceStatusMeta(draft.status);

  const updateLineField = (lineNumber: number, patch: Partial<SmartInvoiceLineItem>) => {
    setDraft((prev) => ({
      ...prev,
      lines: prev.lines.map((l) => (l.lineNumber === lineNumber ? { ...l, ...patch } : l)),
    }));
    setDirtyLines((prev) => new Set(prev).add(lineNumber));
  };

  const buildDraftPatchPayload = () => ({
    invoiceNumber: draft.invoiceNumber,
    invoiceDate: draft.invoiceDate,
    supplierName: draft.supplierName,
    matchedSupplierId: draft.matchedSupplierId,
    createNewSupplier: draft.createNewSupplier,
    allowDuplicateOverride: draft.allowDuplicateOverride,
    notes: draft.notes,
    lines: draft.lines.map((l) => ({
      lineNumber: l.lineNumber,
      rawName: l.rawName,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      matchedProductId: l.matchedProductId,
      createAsNewProduct: l.createAsNewProduct,
      approvedSalePrice: l.approvedSalePrice,
      applyApprovedSalePrice: l.applyApprovedSalePrice,
      skipLine: l.skipLine,
      suggestedNewProduct: l.suggestedNewProduct,
    })),
  });

  const handleSaveDraft = async (): Promise<SmartInvoiceRecord | null> => {
    setSavingDraft(true);
    try {
      const res = await saharAiClient.updateInvoiceDraft(draft.id, buildDraftPatchPayload());
      if (res.success && res.invoice) {
        setDraft(res.invoice);
        setDirtyLines(new Set());
        setDirtyHeader(false);
        onUpdated?.(res.invoice);
        showToast('Nakladnoy loyihasi saqlandi', 'success');
        return res.invoice;
      }
      showToast(res.error || 'Saqlashda xatolik', 'warning');
      return null;
    } finally {
      setSavingDraft(false);
    }
  };

  const handleConfirm = async () => {
    setConfirming(true);
    try {
      // Persist any unsaved inline edits before transactional execution
      if (dirtyLines.size > 0 || dirtyHeader) {
        const saved = await handleSaveDraft();
        if (!saved) return;
      }
      const res = await saharAiClient.confirmInvoice(draft.id, {
        allowDuplicateOverride: Boolean(draft.allowDuplicateOverride),
        notes: draft.notes,
      });
      if (res.success && res.invoice) {
        setDraft(res.invoice);
        onUpdated?.(res.invoice);
        showToast(
          `Kirim bajarildi: ${res.invoice.goodsReceiptNumber || res.invoice.id}`,
          'success'
        );
      } else {
        if (res.invoice) {
          setDraft(res.invoice);
          onUpdated?.(res.invoice);
        }
        showToast(res.error || 'Kirimni tasdiqlashda xatolik', 'warning');
      }
    } finally {
      setConfirming(false);
    }
  };

  const handleReject = async () => {
    setRejecting(true);
    try {
      const res = await saharAiClient.rejectInvoice(
        draft.id,
        rejectReason.trim() || 'Administrator tomonidan rad etildi'
      );
      if (res.success && res.invoice) {
        setDraft(res.invoice);
        setShowRejectBox(false);
        onUpdated?.(res.invoice);
        showToast('Nakladnoy rad etildi', 'info');
      } else {
        showToast(res.error || 'Rad etishda xatolik', 'warning');
      }
    } finally {
      setRejecting(false);
    }
  };

  const vs = draft.validationSummary;

  return (
    <div className="mt-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 p-3.5 text-zinc-900 dark:text-zinc-100 space-y-3">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-zinc-200 dark:border-zinc-800">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
            <span className="inline-flex items-center gap-1 text-zinc-700 dark:text-zinc-300 font-semibold">
              <FileText className="w-3.5 h-3.5 text-purple-600" />
              {draft.fileName}
            </span>
            <span>·</span>
            <span>{draft.pageCount} sahifa</span>
            <span>·</span>
            <span className="tabular-nums">OCR {Math.round((draft.ocrConfidence || 0) * 100)}%</span>
            <span>·</span>
            <span className={`font-semibold ${statusMeta.className}`}>{statusMeta.label}</span>
          </div>

          <div className="mt-2 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <label className="block text-[11px]">
              <span className="text-zinc-500 block mb-0.5">Hujjat №</span>
              <input
                type="text"
                disabled={isLocked}
                value={draft.invoiceNumber || ''}
                onChange={(e) => {
                  setDraft({ ...draft, invoiceNumber: e.target.value });
                  setDirtyHeader(true);
                }}
                placeholder="№ kiritilmagan"
                className="w-full px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-xs font-mono focus:outline-none focus:border-purple-500 disabled:opacity-60"
              />
            </label>

            <label className="block text-[11px]">
              <span className="text-zinc-500 block mb-0.5">Sana</span>
              <input
                type="date"
                disabled={isLocked}
                value={(draft.invoiceDate || '').slice(0, 10)}
                onChange={(e) => {
                  setDraft({ ...draft, invoiceDate: e.target.value });
                  setDirtyHeader(true);
                }}
                className="w-full px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-xs font-mono focus:outline-none focus:border-purple-500 disabled:opacity-60"
              />
            </label>

            <label className="block text-[11px]">
              <span className="text-zinc-500 block mb-0.5">
                Yetkazib beruvchi ({draft.supplierMatchStatus})
              </span>
              {draft.similarSuppliers.length > 0 && !isLocked ? (
                <select
                  value={draft.matchedSupplierId || '__new__'}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '__new__') {
                      setDraft({
                        ...draft,
                        matchedSupplierId: undefined,
                        createNewSupplier: true,
                      });
                    } else {
                      const pick = draft.similarSuppliers.find((s) => s.id === val);
                      setDraft({
                        ...draft,
                        matchedSupplierId: val,
                        matchedSupplierName: pick?.name,
                        createNewSupplier: false,
                      });
                    }
                    setDirtyHeader(true);
                  }}
                  className="w-full px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-xs focus:outline-none"
                >
                  {draft.similarSuppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({Math.round(s.score * 100)}%)
                    </option>
                  ))}
                  <option value="__new__">+ Yangi: {draft.supplierName || 'Yangi ta’minotchi'}</option>
                </select>
              ) : (
                <input
                  type="text"
                  disabled={isLocked}
                  value={draft.matchedSupplierName || draft.supplierName || ''}
                  onChange={(e) => {
                    setDraft({ ...draft, supplierName: e.target.value });
                    setDirtyHeader(true);
                  }}
                  placeholder="Yetkazib beruvchi..."
                  className="w-full px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-xs focus:outline-none disabled:opacity-60"
                />
              )}
            </label>
          </div>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 px-2.5 py-1.5">
          <div className="text-[10px] text-zinc-500">Qator / Miqdor</div>
          <div className="font-bold font-mono tabular-nums">
            {vs.totalLines} ta · {vs.totalQuantity}
          </div>
        </div>
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 px-2.5 py-1.5">
          <div className="text-[10px] text-zinc-500">Hisoblangan summa</div>
          <div className="font-bold font-mono tabular-nums">
            {draft.calculatedGrandTotal.toLocaleString()} so‘m
          </div>
        </div>
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 px-2.5 py-1.5">
          <div className="text-[10px] text-zinc-500">Mos / Noaniq / Yangi</div>
          <div className="font-bold font-mono tabular-nums">
            {vs.exactMatchCount} / {vs.ambiguousCount} / {vs.newProductsCount}
          </div>
        </div>
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 px-2.5 py-1.5">
          <div className="text-[10px] text-zinc-500">Narx oshishi / Xatolar</div>
          <div
            className={`font-bold font-mono tabular-nums ${
              vs.mathErrorsCount > 0 ? 'text-red-600' : vs.priceIncreaseCount > 0 ? 'text-amber-600' : ''
            }`}
          >
            +{vs.priceIncreaseCount} / {vs.mathErrorsCount}
          </div>
        </div>
      </div>

      {/* Duplicate Warning Banner */}
      {draft.duplicateCheck.isDuplicate && (
        <div className="rounded-lg border border-red-300 dark:border-red-800 bg-red-50/70 dark:bg-red-950/30 p-2.5 text-xs space-y-1.5">
          <div className="flex items-start gap-2 font-semibold text-red-700 dark:text-red-300">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{draft.duplicateCheck.duplicateReason}</span>
          </div>
          {!isLocked && (
            <label className="inline-flex items-center gap-2 text-[11px] text-zinc-700 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(draft.allowDuplicateOverride)}
                onChange={(e) => {
                  setDraft({ ...draft, allowDuplicateOverride: e.target.checked });
                  setDirtyHeader(true);
                }}
              />
              <span>Haqiqatan ham qayta kirim qilishga ruxsat beraman (Override)</span>
            </label>
          )}
        </div>
      )}

      {/* Critical Math / Grand Total Warnings */}
      {vs.criticalIssues.length > 0 && (
        <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/25 p-2.5 text-xs text-amber-800 dark:text-amber-300 space-y-0.5">
          {vs.criticalIssues.map((ci, i) => (
            <div key={i} className="flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{ci}</span>
            </div>
          ))}
        </div>
      )}

      {/* 23.9 Editable Goods Receipt Table */}
      <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
        <table className="w-full text-[11px]">
          <thead>
            <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-500">
              <th className="text-left px-2 py-1.5 font-semibold">Mahsulot</th>
              <th className="text-left px-2 py-1.5 font-semibold">Barcode</th>
              <th className="text-right px-2 py-1.5 font-semibold">Miqdor</th>
              <th className="text-left px-2 py-1.5 font-semibold">Birlik</th>
              <th className="text-right px-2 py-1.5 font-semibold">Eski tannarx</th>
              <th className="text-right px-2 py-1.5 font-semibold">Yangi tannarx</th>
              <th className="text-right px-2 py-1.5 font-semibold">Farq</th>
              <th className="text-right px-2 py-1.5 font-semibold">Jami</th>
              <th className="text-left px-2 py-1.5 font-semibold">Holat</th>
            </tr>
          </thead>
          <tbody>
            {draft.lines.map((line) => {
              const badge = getMatchStatusBadge(line);
              const isLowConf = line.lowConfidenceFields.length > 0;

              return (
                <tr
                  key={line.lineNumber}
                  className={`border-b last:border-b-0 border-zinc-100 dark:border-zinc-800/70 align-top ${
                    line.skipLine ? 'opacity-45' : ''
                  }`}
                >
                  <td className="px-2 py-1.5 min-w-[190px] space-y-1">
                    {!isLocked ? (
                      <input
                        type="text"
                        value={line.rawName}
                        onChange={(e) => updateLineField(line.lineNumber, { rawName: e.target.value })}
                        className={`w-full px-1.5 py-0.5 rounded border text-[11px] bg-white dark:bg-zinc-900 focus:outline-none ${
                          isLowConf && line.lowConfidenceFields.includes('nomi')
                            ? 'border-amber-400'
                            : 'border-zinc-200 dark:border-zinc-700'
                        }`}
                      />
                    ) : (
                      <div className="font-medium text-zinc-900 dark:text-zinc-100">{line.rawName}</div>
                    )}

                    {/* Candidate selector for AMBIGUOUS or matched product switch */}
                    {!isLocked && line.candidateMatches.length > 0 && (line.matchStatus === 'AMBIGUOUS' || !line.matchedProductId) && (
                      <select
                        value={line.createAsNewProduct ? '__new__' : line.matchedProductId || ''}
                        onChange={(e) => {
                          const v = e.target.value;
                          if (v === '__new__') {
                            updateLineField(line.lineNumber, {
                              matchedProductId: undefined,
                              createAsNewProduct: true,
                              matchStatus: 'NEW_PRODUCT',
                            });
                          } else {
                            updateLineField(line.lineNumber, {
                              matchedProductId: v,
                              createAsNewProduct: false,
                              matchStatus: 'EXACT',
                            });
                          }
                        }}
                        className="w-full px-1.5 py-0.5 rounded border border-amber-300 dark:border-amber-700 bg-amber-50/50 dark:bg-amber-950/30 text-[10px]"
                      >
                        <option value="">-- Bazadan mosini tanlang --</option>
                        {line.candidateMatches.map((cm) => (
                          <option key={cm.productId} value={cm.productId}>
                            {cm.name} ({Math.round(cm.score * 100)}% · qoldiq: {cm.currentStock})
                          </option>
                        ))}
                        <option value="__new__">+ Yangi mahsulot sifatida yaratish</option>
                      </select>
                    )}

                    {line.matchedProductName && (
                      <div className="text-[10px] text-emerald-700 dark:text-emerald-400">
                        → {line.matchedProductName}
                      </div>
                    )}

                    {/* Optional suggested sale price for NEW PRODUCT */}
                    {!isLocked && line.createAsNewProduct && line.suggestedNewProduct && (
                      <div className="flex items-center gap-1 text-[10px] text-purple-700 dark:text-purple-400">
                        <span>Sotuv narxi:</span>
                        <input
                          type="number"
                          value={line.suggestedNewProduct.price}
                          onChange={(e) =>
                            updateLineField(line.lineNumber, {
                              suggestedNewProduct: {
                                ...line.suggestedNewProduct!,
                                price: Number(e.target.value) || 0,
                              },
                            })
                          }
                          className="w-20 px-1 py-0.5 rounded border border-purple-300 dark:border-purple-700 font-mono tabular-nums bg-white dark:bg-zinc-900"
                        />
                      </div>
                    )}

                    {/* Optional explicit approval to update existing product sale price (NEVER automatic!) */}
                    {!isLocked && line.matchedProductId && line.salePriceWarning && (
                      <div className="text-[10px] text-amber-700 dark:text-amber-400 space-y-0.5">
                        <div>{line.salePriceWarning}</div>
                        <label className="inline-flex items-center gap-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(line.applyApprovedSalePrice)}
                            onChange={(e) =>
                              updateLineField(line.lineNumber, {
                                applyApprovedSalePrice: e.target.checked,
                                approvedSalePrice:
                                  line.approvedSalePrice ||
                                  Math.max(Math.round((line.newCostPrice * 1.2) / 100) * 100, line.newCostPrice + 500),
                              })
                            }
                          />
                          <span>Sotuv narxini ham yangilash:</span>
                          {line.applyApprovedSalePrice && (
                            <input
                              type="number"
                              value={line.approvedSalePrice || 0}
                              onChange={(e) =>
                                updateLineField(line.lineNumber, {
                                  approvedSalePrice: Number(e.target.value) || 0,
                                })
                              }
                              className="w-20 px-1 py-0.5 rounded border border-amber-300 font-mono tabular-nums bg-white dark:bg-zinc-900"
                            />
                          )}
                        </label>
                      </div>
                    )}

                    {line.validationIssues.length > 0 && (
                      <div className="text-[10px] text-red-600 dark:text-red-400">
                        {line.validationIssues.join(' · ')}
                      </div>
                    )}
                    {line.supplierPriceVarianceNote && (
                      <div className="text-[10px] text-blue-600 dark:text-blue-400">
                        {line.supplierPriceVarianceNote}
                      </div>
                    )}
                  </td>

                  <td className="px-2 py-1.5 font-mono text-zinc-500 whitespace-nowrap">
                    {line.matchedBarcode || line.barcode || '-'}
                  </td>

                  <td className="px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                    {!isLocked ? (
                      <input
                        type="number"
                        step="any"
                        value={line.quantity}
                        onChange={(e) =>
                          updateLineField(line.lineNumber, { quantity: Number(e.target.value) || 0 })
                        }
                        className="w-16 text-right px-1.5 py-0.5 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono tabular-nums"
                      />
                    ) : (
                      line.quantity
                    )}
                  </td>

                  <td className="px-2 py-1.5 whitespace-nowrap">
                    <div>{line.unit}</div>
                    {line.unitConversionApplied && (
                      <div className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400">
                        = {line.convertedBaseQuantity} {line.convertedBaseUnit}
                      </div>
                    )}
                  </td>

                  <td className="px-2 py-1.5 text-right font-mono tabular-nums text-zinc-500 whitespace-nowrap">
                    {line.previousCostPrice ? line.previousCostPrice.toLocaleString() : '-'}
                  </td>

                  <td className="px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                    {!isLocked ? (
                      <input
                        type="number"
                        value={line.unitPrice}
                        onChange={(e) =>
                          updateLineField(line.lineNumber, { unitPrice: Number(e.target.value) || 0 })
                        }
                        className="w-24 text-right px-1.5 py-0.5 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono tabular-nums"
                      />
                    ) : (
                      line.newCostPrice.toLocaleString()
                    )}
                  </td>

                  <td
                    className={`px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap ${
                      line.priceDirection === 'INCREASED'
                        ? 'text-red-600 dark:text-red-400 font-semibold'
                        : line.priceDirection === 'DECREASED'
                        ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                        : 'text-zinc-400'
                    }`}
                  >
                    {line.previousCostPrice
                      ? `${line.costDiffPercent > 0 ? '+' : ''}${line.costDiffPercent}%`
                      : 'Yangi'}
                  </td>

                  <td className="px-2 py-1.5 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                    {line.lineTotal.toLocaleString()}
                  </td>

                  <td className="px-2 py-1.5 whitespace-nowrap">
                    <span className={`font-semibold ${badge.className}`}>{badge.label}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Receipt Result Banner when Executed */}
      {draft.status === 'APPROVED_AND_RECEIVED' && draft.receiptResultSummary && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/25 p-2.5 text-xs text-emerald-800 dark:text-emerald-300 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-semibold">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              Kirim hujjati: <span className="font-mono">{draft.receiptResultSummary.receiptNumber}</span> ·{' '}
              {draft.receiptResultSummary.totalUnitsAdded} birlik ·{' '}
              {draft.receiptResultSummary.totalCostUzs.toLocaleString()} so‘m
              {draft.receiptResultSummary.createdProductsCount > 0
                ? ` · ${draft.receiptResultSummary.createdProductsCount} ta yangi mahsulot qo‘shildi`
                : ''}
            </span>
          </div>
          <span className="text-[11px] font-mono">Tasdiqladi: {draft.approvedByName}</span>
        </div>
      )}

      {/* Action Footer */}
      {!isLocked && canApprove && (
        <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
          {showRejectBox && (
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Rad etish sababi (ixtiyoriy)..."
                className="flex-1 px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-xs focus:outline-none"
              />
              <button
                type="button"
                disabled={rejecting}
                onClick={handleReject}
                className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Rad etishni tasdiqlash
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={savingDraft || confirming}
                onClick={handleSaveDraft}
                className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-semibold text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {savingDraft ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>Loyihani saqlash</span>
              </button>

              <button
                type="button"
                disabled={rejecting || confirming}
                onClick={() => setShowRejectBox((p) => !p)}
                className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-semibold text-zinc-700 dark:text-zinc-300 flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>Rad etish</span>
              </button>
            </div>

            <button
              type="button"
              disabled={confirming || savingDraft}
              onClick={handleConfirm}
              className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {confirming ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              <span>Omborga kirimni tasdiqlash</span>
            </button>
          </div>
        </div>
      )}

      {/* 23.14 Audit & Field Edit History */}
      {(draft.editedFieldsHistory.length > 0 || draft.approvedAt) && (
        <div className="pt-1.5 border-t border-zinc-200 dark:border-zinc-800">
          <button
            type="button"
            onClick={() => setShowHistory((p) => !p)}
            className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
          >
            <History className="w-3.5 h-3.5" />
            <span>Tahrir va audit tarixi ({draft.editedFieldsHistory.length} ta o‘zgarish)</span>
            {showHistory ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {showHistory && (
            <div className="mt-2 space-y-1 text-[11px] font-mono text-zinc-600 dark:text-zinc-400">
              {draft.editedFieldsHistory.map((h, hi) => (
                <div key={hi}>
                  • {h.editedAt.slice(0, 16).replace('T', ' ')} · {h.editedBy} ·{' '}
                  {h.lineNumber ? `Qator #${h.lineNumber} ` : ''}
                  {h.field}: {String(h.oldValue ?? '-')} → {String(h.newValue ?? '-')}
                </div>
              ))}
              {draft.approvedAt && (
                <div className="text-emerald-700 dark:text-emerald-400">
                  • {draft.approvedAt.slice(0, 16).replace('T', ' ')} · {draft.approvedByName} · Omborga kirim tasdiqlandi ({draft.goodsReceiptNumber})
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
