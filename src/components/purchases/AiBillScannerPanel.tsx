import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Clock,
  Eye,
  FileScan,
  Loader2,
  Play,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Upload,
  WifiOff,
} from 'lucide-react';
import {
  offlineDb,
  type ExtractedOcrBillPayload,
  type PendingOcrBillRecord,
  type ProductRecord,
  type SupplierRecord,
} from '../../db/offlineDb';
import {formatINR, type Language} from '../../i18n';
import {
  compressBillPhotoFile,
  processQueuedOcrBill,
  queueOfflineOcrBill,
  runPurchaseBillOcr,
} from '../../lib/aiProxyClient';
import {
  calculatePurchaseTotals,
  savePurchaseTransaction,
  type PurchaseLineInput,
} from '../../lib/purchaseEngine';

interface AiBillScannerPanelProps {
  language: Language;
  actorName: string;
  activeBusinessId: string;
  onPurchaseSaved?: () => void;
}

interface ReviewLine extends PurchaseLineInput {
  key: string;
  extracted_name: string;
  auto_matched: boolean;
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Matches an OCR-extracted product name to the closest existing Dexie product
 * using exact substring and token overlap scoring. Returns undefined if no confident match.
 */
function matchExistingProduct(
  extractedName: string,
  products: ProductRecord[],
): ProductRecord | undefined {
  const normTarget = normalizeText(extractedName);
  if (!normTarget) return undefined;

  const targetTokens = normTarget.split(' ').filter((t) => t.length >= 2);
  let bestProduct: ProductRecord | undefined;
  let bestScore = 0;

  for (const prod of products) {
    const normProd = normalizeText(prod.name);
    if (!normProd) continue;

    if (normProd === normTarget) return prod;

    let score = 0;
    if (normProd.includes(normTarget) || normTarget.includes(normProd)) {
      score = 0.85;
    } else if (targetTokens.length > 0) {
      const prodTokens = new Set(normProd.split(' ').filter((t) => t.length >= 2));
      let matches = 0;
      for (const tok of targetTokens) {
        if (prodTokens.has(tok)) matches += 1;
      }
      score = matches / Math.max(targetTokens.length, prodTokens.size);
    }

    if (score > bestScore && score >= 0.5) {
      bestScore = score;
      bestProduct = prod;
    }
  }

  return bestProduct;
}

function matchExistingSupplier(
  extractedSupplier: string,
  suppliers: SupplierRecord[],
): SupplierRecord | undefined {
  const normTarget = normalizeText(extractedSupplier);
  if (!normTarget) return undefined;
  return suppliers.find((s) => {
    const normSup = normalizeText(s.name);
    return normSup === normTarget || normSup.includes(normTarget) || normTarget.includes(normSup);
  });
}

function buildReviewLines(
  payload: ExtractedOcrBillPayload,
  products: ProductRecord[],
): ReviewLine[] {
  return payload.items.map((item, idx) => {
    const matched = matchExistingProduct(item.name, products);
    const rate = Math.max(0, Number(item.purchase_price) || 0);
    return {
      key: `ocr-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      extracted_name: item.name,
      auto_matched: Boolean(matched),
      product_id: matched ? matched.product_id : 'NEW',
      product_name: matched ? matched.name : item.name,
      selling_price: matched ? matched.selling_price : Math.round(rate * 1.15 * 100) / 100,
      unit: matched?.unit ?? 'Piece',
      category: matched?.category ?? 'General',
      qty: Math.max(0.001, Number(item.qty) || 1),
      purchase_price: rate,
      discount_amount: 0,
      gst_rate: Math.min(28, Math.max(0, Number(item.gst_percent) || 0)),
      batch_number: item.batch_no ?? '',
      mfg_date: '',
      expiry_date: item.expiry_date ?? '',
    };
  });
}

export const AiBillScannerPanel: React.FC<AiBillScannerPanelProps> = ({
  language,
  actorName,
  activeBusinessId,
  onPurchaseSaved,
}) => {
  const isHi = language === 'hi';
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const autoProcessingRef = useRef(false);

  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [scanning, setScanning] = useState(false);
  const [processingQueueId, setProcessingQueueId] = useState<number | null>(null);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [providerLabel, setProviderLabel] = useState<string | null>(null);
  const [quotaLabel, setQuotaLabel] = useState<string | null>(null);

  // Editable review state
  const [linkedOcrId, setLinkedOcrId] = useState<string | undefined>(undefined);
  const [reviewSupplierId, setReviewSupplierId] = useState<string>('NEW');
  const [reviewNewSupplierName, setReviewNewSupplierName] = useState<string>('');
  const [reviewInvoiceNo, setReviewInvoiceNo] = useState<string>('');
  const [reviewInvoiceDate, setReviewInvoiceDate] = useState<string>(
    new Date().toISOString().slice(0, 10),
  );
  const [reviewPaidAmount, setReviewPaidAmount] = useState<string>('0');
  const [reviewPaymentMode, setReviewPaymentMode] = useState<'cash' | 'upi' | 'bank'>('bank');
  const [reviewLines, setReviewLines] = useState<ReviewLine[]>([]);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const liveData = useLiveQuery(async () => {
    const [products, suppliers, queuedBills] = await Promise.all([
      offlineDb.products.orderBy('name').toArray(),
      offlineDb.suppliers.orderBy('name').toArray(),
      offlineDb.pending_ocr_bills.orderBy('captured_at').reverse().toArray(),
    ]);
    return {products, suppliers, queuedBills};
  }, []);

  const products = liveData?.products ?? [];
  const suppliers = liveData?.suppliers ?? [];
  const queuedBills = liveData?.queuedBills ?? [];

  const queuedOfflineCount = useMemo(
    () => queuedBills.filter((b) => b.status === 'queued').length,
    [queuedBills],
  );

  const populateReviewForm = useCallback(
    (
      payload: ExtractedOcrBillPayload,
      options?: {previewUrl?: string; ocrId?: string; provider?: string; quota?: string},
    ) => {
      const matchedSup = matchExistingSupplier(payload.supplier, suppliers);
      if (matchedSup) {
        setReviewSupplierId(matchedSup.supplier_id);
        setReviewNewSupplierName(matchedSup.name);
      } else {
        setReviewSupplierId('NEW');
        setReviewNewSupplierName(payload.supplier);
      }

      setReviewInvoiceNo(payload.invoice_no);
      setReviewInvoiceDate(payload.invoice_date || new Date().toISOString().slice(0, 10));
      setReviewPaidAmount('0');
      setReviewLines(buildReviewLines(payload, products));
      setLinkedOcrId(options?.ocrId);
      if (options?.previewUrl !== undefined) {
        setPreviewDataUrl(options.previewUrl);
      }
      if (options?.provider !== undefined) {
        setProviderLabel(options.provider);
      }
      if (options?.quota !== undefined) {
        setQuotaLabel(options.quota);
      }
    },
    [products, suppliers],
  );

  const processSingleQueuedBill = useCallback(
    async (bill: PendingOcrBillRecord, openInReview = true) => {
      if (!bill.id) return;
      setProcessingQueueId(bill.id);
      setError(null);
      try {
        const extracted = await processQueuedOcrBill(bill, activeBusinessId);
        if (openInReview) {
          populateReviewForm(extracted, {
            previewUrl: bill.image_data_url,
            ocrId: bill.ocr_id,
          });
          setNotice(
            isHi
              ? `क्यू किया गया बिल "${extracted.invoice_no}" प्रोसेस हो गया — नीचे जांचें और स्टॉक अपडेट करें।`
              : `Processed queued bill "${extracted.invoice_no}" (${extracted.items.length} items) — review and save below.`,
          );
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to process queued bill.');
      } finally {
        setProcessingQueueId(null);
      }
    },
    [activeBusinessId, isHi, populateReviewForm],
  );

  const autoProcessPendingQueue = useCallback(async () => {
    if (autoProcessingRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    const pending = await offlineDb.pending_ocr_bills
      .where('status')
      .equals('queued')
      .toArray();
    if (pending.length === 0) return;

    autoProcessingRef.current = true;
    let processedCount = 0;
    let firstExtracted: {payload: ExtractedOcrBillPayload; bill: PendingOcrBillRecord} | null =
      null;

    try {
      for (const bill of pending) {
        if (!bill.image_data_url || !bill.id) continue;
        setProcessingQueueId(bill.id);
        try {
          const payload = await processQueuedOcrBill(bill, activeBusinessId);
          processedCount += 1;
          if (!firstExtracted) {
            firstExtracted = {payload, bill};
          }
        } catch {
          // Error is already saved on the bill record with status 'failed'
        }
      }

      if (processedCount > 0) {
        setNotice(
          isHi
            ? `इंटरनेट वापस आते ही ${processedCount} ऑफलाइन बिल अपने-आप स्कैन हो गए।`
            : `Auto-processed ${processedCount} queued offline bill${processedCount > 1 ? 's' : ''} now that you are back online.`,
        );
        if (firstExtracted && reviewLines.length === 0) {
          populateReviewForm(firstExtracted.payload, {
            previewUrl: firstExtracted.bill.image_data_url,
            ocrId: firstExtracted.bill.ocr_id,
          });
        }
      }
    } finally {
      setProcessingQueueId(null);
      autoProcessingRef.current = false;
    }
  }, [activeBusinessId, isHi, populateReviewForm, reviewLines.length]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void autoProcessPendingQueue();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [autoProcessPendingQueue]);

  const handleSelectedPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError(null);
    setNotice(null);
    setScanning(true);

    try {
      const compressed = await compressBillPhotoFile(file);
      setPreviewDataUrl(compressed.dataUrl);

      if (!navigator.onLine) {
        const queued = await queueOfflineOcrBill(compressed);
        setNotice(
          isHi
            ? `आप ऑफलाइन हैं — बिल फोटो "${queued.file_name}" सुरक्षित रूप से "Queued for AI OCR" में सेव हो गई है। ऑनलाइन आते ही यह अपने-आप प्रोसेस होगी।`
            : `Offline Mode: saved bill photo "${queued.file_name}" to IndexedDB ("Queued for AI OCR"). It will auto-process once you are back online.`,
        );
        return;
      }

      const result = await runPurchaseBillOcr({
        businessId: activeBusinessId,
        base64: compressed.base64,
        mimeType: compressed.mimeType,
      });

      const providerText =
        result.provider === 'supabase_edge' ? 'Supabase Edge AI Proxy' : 'Secure Server AI Proxy';
      const quotaText = result.quota
        ? `${result.quota.remaining}/${result.quota.limit} scans left today`
        : undefined;

      populateReviewForm(result.data, {
        previewUrl: compressed.dataUrl,
        ocrId: undefined,
        provider: providerText,
        quota: quotaText,
      });

      setNotice(
        isHi
          ? `${result.data.items.length} आइटम AI द्वारा पहचाने गए — ज़रूरत हो तो एडिट करें और "Save Purchase & Update Stock" दबाएं।`
          : `Extracted ${result.data.items.length} line item${result.data.items.length === 1 ? '' : 's'} from supplier bill. Review, adjust if needed, and save to stock.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process bill photo.');
    } finally {
      setScanning(false);
    }
  };

  const updateReviewLine = (key: string, patch: Partial<ReviewLine>) => {
    setReviewLines((prev) =>
      prev.map((line) => (line.key === key ? {...line, ...patch} : line)),
    );
  };

  const handleSelectLineProduct = (key: string, productId: string) => {
    if (productId === 'NEW') {
      updateReviewLine(key, {
        product_id: 'NEW',
        auto_matched: false,
      });
      return;
    }
    const found = products.find((p) => p.product_id === productId);
    if (!found) return;
    updateReviewLine(key, {
      product_id: found.product_id,
      product_name: found.name,
      selling_price: found.selling_price,
      unit: found.unit,
      category: found.category,
      auto_matched: true,
    });
  };

  const handleAddEmptyReviewRow = () => {
    setReviewLines((prev) => [
      ...prev,
      {
        key: `manual-ocr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        extracted_name: '',
        auto_matched: false,
        product_id: 'NEW',
        product_name: '',
        selling_price: 0,
        unit: 'Piece',
        category: 'General',
        qty: 1,
        purchase_price: 0,
        discount_amount: 0,
        gst_rate: 5,
        batch_number: '',
        mfg_date: '',
        expiry_date: '',
      },
    ]);
  };

  const reviewTotals = useMemo(() => calculatePurchaseTotals(reviewLines), [reviewLines]);

  const handleSaveExtractedPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSaving(true);

    try {
      const saved = await savePurchaseTransaction({
        businessId: activeBusinessId,
        supplierId: reviewSupplierId !== 'NEW' ? reviewSupplierId : undefined,
        newSupplierName: reviewSupplierId === 'NEW' ? reviewNewSupplierName : undefined,
        invoiceNumber: reviewInvoiceNo,
        invoiceDate: reviewInvoiceDate,
        paidAmount: Number(reviewPaidAmount) || 0,
        paymentMode: reviewPaymentMode,
        source: 'ai_ocr',
        linkedOcrId,
        lines: reviewLines,
        actorName,
      });

      setReviewLines([]);
      setPreviewDataUrl(null);
      setLinkedOcrId(undefined);
      setReviewInvoiceNo('');
      setReviewNewSupplierName('');
      setNotice(
        isHi
          ? `AI बिल ${saved.invoice_number} (${formatINR(saved.total_amount)}) सेव हो गया — स्टॉक, बैच और सप्लायर खाता अपडेट हो गए।`
          : `Saved AI OCR purchase ${saved.invoice_number} (${formatINR(saved.total_amount)}) — inventory stock, batches, and supplier balance updated.`,
      );
      onPurchaseSaved?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save purchase.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteQueuedBill = async (id?: number) => {
    if (id === undefined) return;
    await offlineDb.pending_ocr_bills.delete(id);
  };

  const statusLabel = (status: PendingOcrBillRecord['status']) => {
    switch (status) {
      case 'queued':
        return {
          text: isHi ? 'AI OCR के लिए कतार में' : 'Queued for AI OCR',
          cls: 'text-[#F59E0B]',
        };
      case 'processing':
        return {
          text: isHi ? 'स्कैन हो रहा है…' : 'Processing…',
          cls: 'text-[#2563EB]',
        };
      case 'review_needed':
      case 'parsed':
        return {
          text: isHi ? 'समीक्षा के लिए तैयार' : 'Ready to Review',
          cls: 'text-[#10B981]',
        };
      case 'imported':
        return {
          text: isHi ? 'स्टॉक में इम्पोर्ट हो गया' : 'Imported to Stock',
          cls: 'text-slate-500',
        };
      case 'failed':
        return {
          text: isHi ? 'विफल (पुनः प्रयास करें)' : 'Failed — Retry',
          cls: 'text-red-600',
        };
      default:
        return {text: status, cls: 'text-slate-500'};
    }
  };

  return (
    <div className="space-y-5">
      {/* Offline Auto-Process Banner */}
      {queuedOfflineCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5">
          <div className="flex items-start gap-2.5">
            <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#F59E0B]" />
            <div>
              <div className="text-sm font-bold text-amber-950">
                {isHi
                  ? `${queuedOfflineCount} बिल ऑफलाइन कतार में हैं · ऑनलाइन होते ही Auto-process होंगे`
                  : `${queuedOfflineCount} Bill${queuedOfflineCount > 1 ? 's' : ''} Queued for AI OCR · Auto-process when Online`}
              </div>
              <p className="mt-0.5 text-xs text-amber-900">
                {isOnline
                  ? isHi
                    ? 'आप अभी ऑनलाइन हैं — अभी प्रोसेस करने के लिए "Process Now" दबाएं।'
                    : 'Connection restored. Auto-processing queued bills or tap "Process Now" below.'
                  : isHi
                    ? 'फोटो स्थानीय IndexedDB में सुरक्षित है। इंटरनेट जुड़ते ही AI बिल अपने-आप स्कैन होगा।'
                    : 'Compressed bill photos are stored safely offline and will automatically extract items when internet returns.'}
              </p>
            </div>
          </div>
          {isOnline && (
            <button
              type="button"
              disabled={processingQueueId !== null}
              onClick={() => void autoProcessPendingQueue()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
            >
              <Play className="h-3.5 w-3.5" />
              {isHi ? 'अभी सभी प्रोसेस करें' : 'Process All Now'}
            </button>
          )}
        </div>
      )}

      {/* Upload / Capture Hero Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-xl">
            <div className="flex items-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB]">
                <FileScan className="h-5 w-5" />
              </div>
              <h3 className="font-display text-lg font-bold text-[#0F172A]">
                {isHi ? 'AI पेपर बिल स्कैनर (Photo-to-Stock)' : 'AI Paper Bill Scanner (Photo-to-Stock)'}
              </h3>
            </div>
            <p className="mt-1.5 text-sm text-slate-600">
              {isHi
                ? 'सप्लायर के कागज़ के बिल की फोटो खींचें या अपलोड करें। AI सप्लायर, इनवॉइस नंबर, आइटम, मात्रा, खरीद दर, GST %, बैच और एक्सपायरी अपने-आप पढ़ लेगा।'
                : 'Snap or upload a supplier paper invoice. Gemini Vision extracts supplier details, invoice no, items, qty, purchase rate, GST %, batch no, and expiry into an editable table.'}
            </p>
            {!isOnline && (
              <div className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#F59E0B]">
                <WifiOff className="h-4 w-4" />
                <span>
                  {isHi
                    ? 'ऑफलाइन मोड: फोटो "Queued for AI OCR" में सेव होगी और ऑनलाइन आने पर प्रोसेस होगी।'
                    : 'Offline Mode active: photos will be queued locally and auto-processed when back online.'}
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => void handleSelectedPhoto(e)}
              className="hidden"
            />
            <input
              ref={uploadInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => void handleSelectedPhoto(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={scanning}
              onClick={() => cameraInputRef.current?.click()}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#1D4ED8] disabled:opacity-50 whitespace-nowrap"
            >
              {scanning ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Camera className="h-4 w-4" />
              )}
              <span>
                {scanning
                  ? isHi
                    ? 'AI बिल पढ़ रहा है…'
                    : 'Scanning Paper Bill…'
                  : isHi
                    ? 'कैमरे से बिल खींचें'
                    : 'Capture Bill Photo'}
              </span>
            </button>
            <button
              type="button"
              disabled={scanning}
              onClick={() => uploadInputRef.current?.click()}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-[#0F172A] hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
            >
              <Upload className="h-4 w-4 text-slate-500" />
              <span>{isHi ? 'फोटो अपलोड करें' : 'Upload Bill Image'}</span>
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="mt-4 flex items-start gap-2 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-900"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
            <span>{notice}</span>
          </div>
        )}
      </section>

      {/* Editable AI Extraction Review Form */}
      {reviewLines.length > 0 && (
        <form
          onSubmit={(e) => void handleSaveExtractedPurchase(e)}
          className="space-y-4 rounded-2xl border border-blue-200 bg-white p-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#2563EB]" />
                <h4 className="font-display text-base font-bold text-[#0F172A]">
                  {isHi
                    ? 'AI द्वारा निकाले गए आइटम जांचें और एडिट करें'
                    : 'Review & Edit Extracted Purchase Bill'}
                </h4>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                <span>
                  {reviewLines.filter((l) => l.product_id !== 'NEW').length}{' '}
                  {isHi ? 'मौजूदा स्टॉक से मैच' : 'matched to existing stock'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-[#2563EB]">
                  {reviewLines.filter((l) => l.product_id === 'NEW').length}{' '}
                  {isHi ? 'नए प्रोडक्ट बनेंगे' : 'marked as New Product'}
                </span>
                {providerLabel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{providerLabel}</span>
                  </>
                )}
                {quotaLabel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{quotaLabel}</span>
                  </>
                )}
              </div>
            </div>

            {previewDataUrl && (
              <div className="flex items-center gap-3">
                <img
                  src={previewDataUrl}
                  alt="Scanned supplier paper bill preview"
                  className="h-14 w-14 rounded-xl border border-slate-200 object-cover"
                />
                <button
                  type="button"
                  onClick={() => {
                    setReviewLines([]);
                    setPreviewDataUrl(null);
                    setLinkedOcrId(undefined);
                  }}
                  className="text-xs font-semibold text-slate-500 hover:text-red-600"
                >
                  {isHi ? 'हटाएं' : 'Discard'}
                </button>
              </div>
            )}
          </div>

          {/* Supplier / Invoice / Date / Upfront Paid */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {isHi ? 'सप्लायर *' : 'Supplier *'}
              </label>
              <select
                value={reviewSupplierId}
                onChange={(e) => {
                  const val = e.target.value;
                  setReviewSupplierId(val);
                  if (val !== 'NEW') {
                    const sup = suppliers.find((s) => s.supplier_id === val);
                    if (sup) setReviewNewSupplierName(sup.name);
                  }
                }}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              >
                <option value="NEW">+ New Supplier (Auto-create)</option>
                {suppliers.map((s) => (
                  <option key={s.supplier_id} value={s.supplier_id}>
                    {s.name}
                  </option>
                ))}
              </select>
              {reviewSupplierId === 'NEW' && (
                <input
                  type="text"
                  required
                  value={reviewNewSupplierName}
                  onChange={(e) => setReviewNewSupplierName(e.target.value)}
                  placeholder="Supplier name"
                  className="mt-1.5 min-h-[38px] w-full rounded-xl border border-blue-200 px-3 text-xs text-[#0F172A]"
                />
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {isHi ? 'इनवॉइस नंबर *' : 'Invoice No *'}
              </label>
              <input
                type="text"
                required
                value={reviewInvoiceNo}
                onChange={(e) => setReviewInvoiceNo(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 px-3 font-mono text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {isHi ? 'इनवॉइस तारीख *' : 'Invoice Date *'}
              </label>
              <input
                type="date"
                required
                value={reviewInvoiceDate}
                onChange={(e) => setReviewInvoiceDate(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 px-3 font-mono text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">
                  {isHi ? 'अभी भुगतान (₹)' : 'Paid Upfront (₹)'}
                </label>
                <button
                  type="button"
                  onClick={() => setReviewPaidAmount(String(reviewTotals.grandTotal))}
                  className="text-[11px] font-semibold text-[#10B981] hover:underline"
                >
                  Full Paid
                </button>
              </div>
              <div className="mt-1 flex gap-1.5">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={reviewPaidAmount}
                  onChange={(e) => setReviewPaidAmount(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3 font-mono text-sm tabular-nums focus:border-[#2563EB] focus:outline-none"
                />
                <select
                  value={reviewPaymentMode}
                  onChange={(e) =>
                    setReviewPaymentMode(e.target.value as 'cash' | 'upi' | 'bank')
                  }
                  className="min-h-[42px] w-20 shrink-0 rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold text-[#0F172A]"
                >
                  <option value="bank">Bank</option>
                  <option value="upi">UPI</option>
                  <option value="cash">Cash</option>
                </select>
              </div>
            </div>
          </div>

          {/* Editable Extracted Items Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[820px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <th className="px-3 py-2.5">Matched Product / New Product</th>
                  <th className="w-20 px-2 py-2.5">Qty</th>
                  <th className="w-28 px-2 py-2.5">Buy Rate (₹)</th>
                  <th className="w-28 px-2 py-2.5">Sell Price (₹)</th>
                  <th className="w-20 px-2 py-2.5">GST %</th>
                  <th className="w-28 px-2 py-2.5">Batch No</th>
                  <th className="w-32 px-2 py-2.5">Expiry</th>
                  <th className="w-24 px-2 py-2.5 text-right">Line Total</th>
                  <th className="w-10 px-2 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reviewLines.map((line) => {
                  const lineTotal =
                    line.qty * line.purchase_price * (1 + (line.gst_rate || 0) / 100);
                  const isNew = line.product_id === 'NEW';
                  return (
                    <tr key={line.key} className="align-top hover:bg-slate-50/50">
                      <td className="px-3 py-2.5">
                        <select
                          value={line.product_id}
                          onChange={(e) => handleSelectLineProduct(line.key, e.target.value)}
                          className={`min-h-[36px] w-full rounded-lg border px-2 text-xs font-medium ${
                            isNew
                              ? 'border-blue-300 bg-blue-50/50 text-[#2563EB]'
                              : 'border-emerald-200 bg-emerald-50/40 text-[#0F172A]'
                          }`}
                        >
                          <option value="NEW">+ New Product (Auto-create)</option>
                          {products.map((p) => (
                            <option key={p.product_id} value={p.product_id}>
                              {p.name} (Stock: {p.stock_qty})
                            </option>
                          ))}
                        </select>
                        {isNew && (
                          <input
                            type="text"
                            required
                            value={line.product_name}
                            onChange={(e) =>
                              updateReviewLine(line.key, {product_name: e.target.value})
                            }
                            placeholder="New product name"
                            className="mt-1.5 min-h-[34px] w-full rounded-lg border border-slate-200 bg-white px-2 text-xs text-[#0F172A]"
                          />
                        )}
                        {line.extracted_name && line.extracted_name !== line.product_name && (
                          <div className="mt-1 text-[11px] text-slate-500">
                            OCR read: “{line.extracted_name}”
                          </div>
                        )}
                      </td>
                      <td className="px-2 py-2.5">
                        <input
                          type="number"
                          required
                          min="0.001"
                          step="0.001"
                          value={line.qty}
                          onChange={(e) =>
                            updateReviewLine(line.key, {qty: Number(e.target.value) || 0})
                          }
                          className="min-h-[36px] w-full rounded-lg border border-slate-200 px-2 font-mono text-xs tabular-nums"
                        />
                      </td>
                      <td className="px-2 py-2.5">
                        <input
                          type="number"
                          required
                          min="0"
                          step="0.01"
                          value={line.purchase_price}
                          onChange={(e) =>
                            updateReviewLine(line.key, {
                              purchase_price: Number(e.target.value) || 0,
                            })
                          }
                          className="min-h-[36px] w-full rounded-lg border border-slate-200 px-2 font-mono text-xs tabular-nums"
                        />
                      </td>
                      <td className="px-2 py-2.5">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          disabled={!isNew}
                          value={line.selling_price ?? 0}
                          onChange={(e) =>
                            updateReviewLine(line.key, {
                              selling_price: Number(e.target.value) || 0,
                            })
                          }
                          className="min-h-[36px] w-full rounded-lg border border-slate-200 px-2 font-mono text-xs tabular-nums disabled:bg-slate-50 disabled:text-slate-400"
                        />
                      </td>
                      <td className="px-2 py-2.5">
                        <select
                          value={line.gst_rate}
                          onChange={(e) =>
                            updateReviewLine(line.key, {gst_rate: Number(e.target.value)})
                          }
                          className="min-h-[36px] w-full rounded-lg border border-slate-200 bg-white px-1.5 font-mono text-xs"
                        >
                          {[0, 5, 12, 18, 28].map((r) => (
                            <option key={r} value={r}>
                              {r}%
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2 py-2.5">
                        <input
                          type="text"
                          value={line.batch_number ?? ''}
                          onChange={(e) =>
                            updateReviewLine(line.key, {batch_number: e.target.value})
                          }
                          placeholder="Batch"
                          className="min-h-[36px] w-full rounded-lg border border-slate-200 px-2 font-mono text-xs"
                        />
                      </td>
                      <td className="px-2 py-2.5">
                        <input
                          type="date"
                          value={line.expiry_date ?? ''}
                          onChange={(e) =>
                            updateReviewLine(line.key, {expiry_date: e.target.value})
                          }
                          className="min-h-[36px] w-full rounded-lg border border-slate-200 px-1.5 font-mono text-xs"
                        />
                      </td>
                      <td className="px-2 py-3 text-right font-mono font-bold text-[#0F172A] tabular-nums">
                        {formatINR(lineTotal)}
                      </td>
                      <td className="px-2 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={() =>
                            setReviewLines((prev) => prev.filter((l) => l.key !== line.key))
                          }
                          aria-label="Remove extracted row"
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={handleAddEmptyReviewRow}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-50"
              >
                <Plus className="h-3.5 w-3.5" />
                {isHi ? 'छूटा आइटम जोड़ें' : 'Add Missing Row'}
              </button>
              <div className="flex flex-wrap gap-x-4 text-xs text-slate-600">
                <span>
                  Subtotal:{' '}
                  <strong className="font-mono text-[#0F172A] tabular-nums">
                    {formatINR(reviewTotals.subtotal)}
                  </strong>
                </span>
                <span>
                  GST:{' '}
                  <strong className="font-mono text-[#0F172A] tabular-nums">
                    {formatINR(reviewTotals.gstAmount)}
                  </strong>
                </span>
                <span>
                  Total:{' '}
                  <strong className="font-mono text-base text-[#0F172A] tabular-nums">
                    {formatINR(reviewTotals.grandTotal)}
                  </strong>
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#10B981] px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-600 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>
                {saving
                  ? isHi
                    ? 'स्टॉक अपडेट हो रहा है…'
                    : 'Updating Stock…'
                  : isHi
                    ? 'खरीद सेव करें और स्टॉक अपडेट करें'
                    : 'Save Purchase & Update Stock'}
              </span>
            </button>
          </div>
        </form>
      )}

      {/* Offline & Pending OCR Bills Queue */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
          <div>
            <h4 className="font-display text-base font-bold text-[#0F172A]">
              {isHi ? 'ऑफलाइन और पेंडिंग AI OCR बिल कतार' : 'Offline & Pending AI OCR Bill Queue'}
            </h4>
            <p className="mt-0.5 text-xs text-slate-500">
              {isHi
                ? 'ऑफलाइन खींची गई बिल फोटो यहाँ सेव रहती हैं और इंटरनेट आते ही प्रोसेस हो जाती हैं।'
                : 'Paper bills captured offline or awaiting review live here in IndexedDB.'}
            </p>
          </div>
          <span className="font-mono text-xs font-semibold text-slate-500 tabular-nums">
            {queuedBills.length} {isHi ? 'रिकॉर्ड' : 'records'}
          </span>
        </div>

        {queuedBills.length === 0 ? (
          <p className="rounded-xl bg-slate-50 px-4 py-5 text-center text-xs text-slate-500">
            {isHi
              ? 'अभी कोई ऑफलाइन या पेंडिंग OCR बिल नहीं है। ऊपर से बिल फोटो खींचें या अपलोड करें।'
              : 'No queued or pending OCR bills yet. Capture or upload a supplier bill above to get started.'}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {queuedBills.map((bill) => {
              const st = statusLabel(bill.status);
              const isBusy = processingQueueId === bill.id || bill.status === 'processing';
              const canProcess =
                (bill.status === 'queued' || bill.status === 'failed') &&
                Boolean(bill.image_data_url);
              const canReview =
                (bill.status === 'review_needed' || bill.status === 'parsed') &&
                Boolean(bill.extracted_data);

              return (
                <li
                  key={bill.ocr_id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {bill.image_data_url ? (
                      <img
                        src={bill.image_data_url}
                        alt={bill.file_name ?? 'Supplier bill'}
                        className="h-12 w-12 shrink-0 rounded-xl border border-slate-200 object-cover"
                      />
                    ) : (
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
                        <FileScan className="h-5 w-5" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-[#0F172A]">
                        {bill.supplier_name || bill.file_name || 'Supplier Paper Bill'}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                        <span className={`font-semibold ${st.cls}`}>{st.text}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{bill.invoice_number}</span>
                        {bill.extracted_items_count > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {bill.extracted_items_count} items ({formatINR(bill.estimated_total)})
                            </span>
                          </>
                        )}
                      </div>
                      {bill.error_message && (
                        <div className="mt-0.5 text-[11px] font-medium text-red-600">
                          {bill.error_message}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {canProcess && (
                      <button
                        type="button"
                        disabled={!isOnline || isBusy}
                        onClick={() => void processSingleQueuedBill(bill, true)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#2563EB] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-45 whitespace-nowrap"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Play className="h-3.5 w-3.5" />
                        )}
                        <span>{isHi ? 'अभी प्रोसेस करें' : 'Process Now'}</span>
                      </button>
                    )}

                    {canReview && bill.extracted_data && (
                      <button
                        type="button"
                        onClick={() =>
                          populateReviewForm(bill.extracted_data!, {
                            previewUrl: bill.image_data_url,
                            ocrId: bill.ocr_id,
                          })
                        }
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#10B981] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-600 whitespace-nowrap"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>{isHi ? 'जांचें और सेव करें' : 'Review & Import'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => void handleDeleteQueuedBill(bill.id)}
                      aria-label="Delete queued bill"
                      className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};
