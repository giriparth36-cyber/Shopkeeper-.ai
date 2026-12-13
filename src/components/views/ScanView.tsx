import React, {useCallback, useEffect, useRef, useState} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {Html5Qrcode, Html5QrcodeSupportedFormats} from 'html5-qrcode';
import {
  AlertCircle,
  Barcode,
  Camera,
  CameraOff,
  CheckCircle2,
  Edit3,
  FileScan,
  Flashlight,
  Package,
  RefreshCw,
  Search,
  ShoppingBag,
  X,
} from 'lucide-react';
import {offlineDb, type ProductRecord, type TeamRole} from '../../db/offlineDb';
import {formatINR, type Language} from '../../i18n';
import {computeSellableStock} from '../../lib/inventoryEngine';
import {getRolePermissions} from '../../lib/rbac';
import type {PosCartItem} from '../../types/cart';
import {QuickAddProductModal} from '../inventory/QuickAddProductModal';
import {AiBillScannerPanel} from '../purchases/AiBillScannerPanel';

interface ScanViewProps {
  language: Language;
  actorName: string;
  activeBusinessId: string;
  activeRole?: TeamRole;
  onAddToCart: (item: PosCartItem) => void;
}

const SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.QR_CODE,
];

const SCANNER_REGION_ID = 'stocksmart-barcode-reader';

export const ScanView: React.FC<ScanViewProps> = ({
  language,
  actorName,
  activeBusinessId,
  activeRole = 'owner',
  onAddToCart,
}) => {
  const isHi = language === 'hi';
  const canEditStock = getRolePermissions(activeRole).canEditPurchasePrice;

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastCodeRef = useRef<{code: string; at: number}>({code: '', at: 0});

  const [scanMode, setScanMode] = useState<'barcode' | 'paper_bill'>('barcode');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameras, setCameras] = useState<Array<{id: string; label: string}>>([]);
  const [cameraIndex, setCameraIndex] = useState(0);
  const [torchOn, setTorchOn] = useState(false);
  const [torchNotice, setTorchNotice] = useState<string | null>(null);

  const [manualCode, setManualCode] = useState('');
  const [foundProduct, setFoundProduct] = useState<{
    product: ProductRecord;
    sellableQty: number;
    expiredQty: number;
  } | null>(null);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductRecord | null>(null);
  const [prefilledBarcode, setPrefilledBarcode] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const productsWithBarcodes = useLiveQuery(
    async () => (await offlineDb.products.toArray()).filter((p) => Boolean(p.barcode)),
    [],
  );

  const pendingOcrBills = useLiveQuery(
    () => offlineDb.pending_ocr_bills.orderBy('captured_at').reverse().toArray(),
    [],
  );

  const stopCamera = useCallback(async () => {
    const instance = scannerRef.current;
    if (instance) {
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
      } catch {
        // Ignore stop errors if stream already closed
      }
      try {
        instance.clear();
      } catch {
        // Ignore clear errors
      }
      scannerRef.current = null;
    }
    setCameraActive(false);
    setTorchOn(false);
  }, []);

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, [stopCamera]);

  const lookupBarcode = useCallback(async (rawCode: string) => {
    const code = rawCode.trim();
    if (!code) return;

    const allProducts = await offlineDb.products.toArray();
    const matched = allProducts.find(
      (p) =>
        p.barcode?.trim().toLowerCase() === code.toLowerCase() ||
        p.sku.trim().toLowerCase() === code.toLowerCase(),
    );

    if (matched) {
      const batches = await offlineDb.product_batches
        .where('product_id')
        .equals(matched.product_id)
        .toArray();
      const stockInfo = computeSellableStock(matched, batches);
      setFoundProduct({
        product: matched,
        sellableQty: stockInfo.sellableQty,
        expiredQty: stockInfo.expiredQty,
      });
    } else {
      // Not found -> Open Quick Add modal with scanned barcode pre-filled
      setFoundProduct(null);
      setEditingProduct(null);
      setPrefilledBarcode(code);
      setQuickAddOpen(true);
    }
  }, []);

  const startCamera = useCallback(
    async (requestedIndex?: number) => {
      setCameraError(null);
      setTorchNotice(null);
      setCameraStarting(true);

      try {
        await stopCamera();

        let available = cameras;
        if (available.length === 0) {
          try {
            const devices = await Html5Qrcode.getCameras();
            available = devices.map((d, idx) => ({
              id: d.id,
              label: d.label || `Camera ${idx + 1}`,
            }));
            setCameras(available);
          } catch {
            // Fallback to facingMode environment if enumerate fails before permission
            available = [];
          }
        }

        const idx =
          requestedIndex !== undefined
            ? requestedIndex
            : available.length > 0
              ? cameraIndex % available.length
              : 0;
        setCameraIndex(idx);

        const scanner = new Html5Qrcode(SCANNER_REGION_ID, {
          formatsToSupport: SUPPORTED_FORMATS,
          verbose: false,
        });
        scannerRef.current = scanner;

        const cameraTarget =
          available.length > 0 ? available[idx].id : {facingMode: 'environment'};

        await scanner.start(
          cameraTarget,
          {
            fps: 10,
            qrbox: {width: 260, height: 150},
            aspectRatio: 1.5,
          },
          (decodedText) => {
            const now = Date.now();
            if (
              decodedText === lastCodeRef.current.code &&
              now - lastCodeRef.current.at < 2000
            ) {
              return;
            }
            lastCodeRef.current = {code: decodedText, at: now};
            setManualCode(decodedText);
            void lookupBarcode(decodedText);
          },
          () => {
            // Ignore frame-by-frame decode misses
          },
        );

        setCameraActive(true);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Camera access denied or unavailable on this device.';
        setCameraError(
          isHi
            ? `कैमरा शुरू नहीं हो सका (${msg})। नीचे मैन्युअल बारकोड खोज का उपयोग करें।`
            : `Camera unavailable (${msg}). Use Manual Barcode Search below.`,
        );
        setCameraActive(false);
      } finally {
        setCameraStarting(false);
      }
    },
    [cameras, cameraIndex, isHi, lookupBarcode, stopCamera],
  );

  const handleSwitchCamera = async () => {
    if (cameras.length < 2) {
      setTorchNotice(
        isHi ? 'इस डिवाइस पर केवल एक कैमरा उपलब्ध है।' : 'Only one camera detected on this device.',
      );
      return;
    }
    const nextIdx = (cameraIndex + 1) % cameras.length;
    await startCamera(nextIdx);
  };

  const handleToggleTorch = async () => {
    setTorchNotice(null);
    const scanner = scannerRef.current;
    if (!scanner || !cameraActive) return;

    try {
      const nextTorch = !torchOn;
      await scanner.applyVideoConstraints({
        advanced: [{torch: nextTorch} as MediaTrackConstraintSet],
      });
      setTorchOn(nextTorch);
    } catch {
      setTorchNotice(
        isHi
          ? 'इस कैमरे में फ्लैशलाइट (Torch) सपोर्ट उपलब्ध नहीं है।'
          : 'Torch / flashlight control is not supported by this camera.',
      );
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void lookupBarcode(manualCode);
  };

  const handleAddScannedToCart = () => {
    if (!foundProduct || foundProduct.sellableQty <= 0) return;
    onAddToCart({
      cart_key: foundProduct.product.product_id,
      product_id: foundProduct.product.product_id,
      name: foundProduct.product.name,
      unit: foundProduct.product.unit,
      qty: 1,
      unit_price: foundProduct.product.selling_price,
      gst_rate: foundProduct.product.gst_rate,
      is_loose_item: foundProduct.product.is_loose_item,
    });
    setToast(
      isHi
        ? `${foundProduct.product.name} POS कार्ट में जुड़ गया`
        : `Added ${foundProduct.product.name} to POS Cart`,
    );
    setFoundProduct(null);
    setTimeout(() => setToast(null), 3000);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#0F172A]">
            {scanMode === 'barcode'
              ? isHi
                ? 'बारकोड और QR स्कैनर'
                : 'Barcode & QR Scanner'
              : isHi
                ? 'AI पेपर बिल स्कैनर (Photo-to-Stock)'
                : 'AI Paper Bill Scanner'}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {scanMode === 'barcode'
              ? isHi
                ? 'EAN-13, EAN-8, UPC-A/E, Code 128, Code 39 और QR कोड स्कैन करें — आइटम न मिलने पर Quick Add अपने-आप खुलेगा।'
                : 'Supports EAN-13, EAN-8, UPC-A, UPC-E, Code 128, Code 39, and QR Code with instant local Dexie lookup.'
              : isHi
                ? 'सप्लायर के कागज़ के बिल की फोटो से सीधे स्टॉक अपडेट करें — ऑफलाइन होने पर बिल अपने-आप क्यू में सेव होगा।'
                : 'Snap or upload a supplier paper bill to extract items into stock automatically — works online and queues offline.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setScanMode('barcode')}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
              scanMode === 'barcode'
                ? 'bg-[#2563EB] text-white'
                : 'border border-slate-200 bg-white text-[#0F172A] hover:bg-slate-50'
            }`}
          >
            <Barcode className="h-4 w-4" />
            <span>{isHi ? 'बारकोड / QR' : 'Barcode / QR'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              void stopCamera();
              setScanMode('paper_bill');
            }}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
              scanMode === 'paper_bill'
                ? 'bg-[#2563EB] text-white'
                : 'border border-slate-200 bg-white text-[#0F172A] hover:bg-slate-50'
            }`}
          >
            <FileScan className="h-4 w-4" />
            <span>{isHi ? 'AI पेपर बिल OCR' : 'AI Paper Bill OCR'}</span>
          </button>
        </div>
      </div>

      {toast && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{toast}</span>
        </div>
      )}

      {scanMode === 'paper_bill' ? (
        <AiBillScannerPanel
          language={language}
          actorName={actorName}
          activeBusinessId={activeBusinessId}
        />
      ) : (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Camera Scanner Frame & Controls */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-bold text-[#0F172A]">
              {isHi ? 'लाइव कैमरा स्कैनर' : 'Live Camera Viewfinder'}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!cameraActive ? (
                <button
                  type="button"
                  disabled={cameraStarting}
                  onClick={() => void startCamera()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50 whitespace-nowrap"
                >
                  <Camera className="h-4 w-4" />
                  {cameraStarting
                    ? isHi
                      ? 'कैमरा चालू हो रहा है…'
                      : 'Starting Camera…'
                    : isHi
                      ? 'कैमरा स्कैन शुरू करें'
                      : 'Start Camera Scan'}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void handleToggleTorch()}
                    className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold whitespace-nowrap ${
                      torchOn
                        ? 'border-amber-300 bg-amber-50 text-amber-900'
                        : 'border-slate-200 bg-white text-[#0F172A] hover:bg-slate-50'
                    }`}
                  >
                    <Flashlight className="h-4 w-4" />
                    {torchOn ? (isHi ? 'टॉर्च बंद' : 'Torch On') : isHi ? 'टॉर्च' : 'Torch'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSwitchCamera()}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-50 whitespace-nowrap"
                  >
                    <RefreshCw className="h-4 w-4" />
                    {isHi ? 'कैमरा बदलें' : 'Switch Camera'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void stopCamera()}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-700 whitespace-nowrap"
                  >
                    <CameraOff className="h-4 w-4" />
                    {isHi ? 'बंद करें' : 'Stop'}
                  </button>
                </>
              )}
            </div>
          </div>

          {/* html5-qrcode mount container */}
          <div className="relative mt-4 overflow-hidden rounded-xl border border-slate-200 bg-slate-950">
            <div
              id={SCANNER_REGION_ID}
              className="min-h-[240px] w-full [&>video]:w-full [&>video]:object-cover"
            />
            {!cameraActive && !cameraStarting && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-slate-900/90 px-6 text-center text-white">
                <Barcode className="h-10 w-10 text-blue-400" />
                <p className="mt-3 font-display text-sm font-semibold">
                  {isHi
                    ? 'स्कैन करने के लिए "कैमरा स्कैन शुरू करें" दबाएं'
                    : 'Tap "Start Camera Scan" to scan product barcodes'}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  EAN-13 · EAN-8 · UPC-A · UPC-E · Code 128 · Code 39 · QR
                </p>
              </div>
            )}
          </div>

          {cameraError && (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-950"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
              <span>{cameraError}</span>
            </div>
          )}

          {torchNotice && (
            <p className="mt-2.5 text-xs text-slate-500">{torchNotice}</p>
          )}
        </section>

        {/* Right: Manual Barcode Search Fallback & Quick Test Barcodes */}
        <section className="flex flex-col justify-between gap-5 rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-5">
          <div>
            <h3 className="font-display text-base font-bold text-[#0F172A]">
              {isHi ? 'मैन्युअल बारकोड / SKU खोज' : 'Manual Barcode / SKU Lookup'}
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              {isHi
                ? 'USB बारकोड स्कैनर या कीबोर्ड से बारकोड डालें। न मिलने पर नया प्रोडक्ट जोड़ने की विंडो खुलेगी।'
                : 'Type, paste, or use a USB scanner. Unmatched barcodes automatically open Quick Add pre-filled.'}
            </p>

            <form onSubmit={handleManualSubmit} className="mt-4 flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  placeholder="e.g. 8901725121105"
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 py-2 pr-3 pl-9 font-mono text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="inline-flex min-h-[44px] items-center rounded-xl bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
              >
                {isHi ? 'खोजें' : 'Lookup'}
              </button>
            </form>

            {/* Quick Tap Existing Barcodes (helpful on desktop without webcam) */}
            {productsWithBarcodes && productsWithBarcodes.length > 0 && (
              <div className="mt-5">
                <div className="text-xs font-semibold text-slate-500">
                  {isHi ? 'स्टॉक में मौजूद बारकोड (टेस्ट के लिए टैप करें)' : 'Quick Test Local Barcodes'}
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {productsWithBarcodes.slice(0, 6).map((prod) => (
                    <button
                      key={prod.product_id}
                      type="button"
                      onClick={() => {
                        setManualCode(prod.barcode ?? '');
                        void lookupBarcode(prod.barcode ?? '');
                      }}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 hover:border-[#2563EB] hover:bg-blue-50 hover:text-[#2563EB]"
                    >
                      <span className="font-mono text-[11px]">{prod.barcode}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Stage 1 Pending OCR Bills Summary preserved cleanly */}
          {pendingOcrBills && pendingOcrBills.length > 0 && (
            <div className="border-t border-slate-100 pt-4">
              <div className="text-xs font-semibold text-slate-500">
                {isHi ? 'पेंडिंग सप्लायर OCR बिल' : 'Queued Supplier OCR Bills'}
              </div>
              <ul className="mt-2 space-y-2">
                {pendingOcrBills.slice(0, 3).map((bill) => (
                  <li
                    key={bill.ocr_id}
                    className="flex items-center justify-between text-xs text-slate-700"
                  >
                    <span className="truncate font-medium">
                      {bill.supplier_name ?? bill.invoice_number}
                    </span>
                    <span className="font-mono font-semibold text-[#F59E0B] tabular-nums">
                      {bill.extracted_items_count} items · {formatINR(bill.estimated_total)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
      )}

      {/* Found Product Quick Action Sheet */}
      {foundProduct && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F172A]/45 p-3 backdrop-blur-xs sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="scan-result-title"
        >
          <div
            className="fixed inset-0"
            onClick={() => setFoundProduct(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-[#10B981]">
                  <Package className="h-5 w-5" />
                </div>
                <div>
                  <h3
                    id="scan-result-title"
                    className="font-display text-base font-bold text-[#0F172A]"
                  >
                    {foundProduct.product.name}
                  </h3>
                  <div className="mt-0.5 font-mono text-xs text-slate-500">
                    {foundProduct.product.barcode ?? foundProduct.product.sku} ·{' '}
                    {foundProduct.product.category}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setFoundProduct(null)}
                aria-label="Close"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-slate-50 px-3.5 py-2.5">
                <div className="text-xs text-slate-500">
                  {isHi ? 'बिक्री मूल्य' : 'Selling Price'}
                </div>
                <div className="mt-0.5 font-mono text-lg font-bold text-[#0F172A] tabular-nums">
                  {formatINR(foundProduct.product.selling_price)}/{foundProduct.product.unit}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 px-3.5 py-2.5">
                <div className="text-xs text-slate-500">
                  {isHi ? 'बेचने योग्य स्टॉक' : 'Sellable Stock'}
                </div>
                <div
                  className={`mt-0.5 font-mono text-lg font-bold tabular-nums ${
                    foundProduct.sellableQty <= 0 ? 'text-red-600' : 'text-[#10B981]'
                  }`}
                >
                  {foundProduct.sellableQty} {foundProduct.product.unit}
                </div>
              </div>
            </div>

            {foundProduct.expiredQty > 0 && (
              <p className="mt-2.5 text-xs font-medium text-red-600">
                {foundProduct.expiredQty} expired unit(s) automatically excluded from sellable stock.
              </p>
            )}

            <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                disabled={foundProduct.sellableQty <= 0}
                onClick={handleAddScannedToCart}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-45"
              >
                <ShoppingBag className="h-4 w-4" />
                {isHi ? 'POS कार्ट में जोड़ें' : 'Add to POS Cart'}
              </button>
              {canEditStock && (
                <button
                  type="button"
                  onClick={() => {
                    const target = foundProduct.product;
                    setFoundProduct(null);
                    setEditingProduct(target);
                    setPrefilledBarcode('');
                    setQuickAddOpen(true);
                  }}
                  className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-[#0F172A] hover:bg-slate-50"
                >
                  <Edit3 className="h-4 w-4" />
                  {isHi ? 'स्टॉक देखें / एडिट करें' : 'View / Edit Stock'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Quick Add / Edit Product Modal (pre-filled when barcode not found) */}
      <QuickAddProductModal
        open={quickAddOpen}
        onClose={() => {
          setQuickAddOpen(false);
          setEditingProduct(null);
          setPrefilledBarcode('');
        }}
        editingProduct={editingProduct}
        prefilledBarcode={prefilledBarcode}
        language={language}
        actorName={actorName}
        activeBusinessId={activeBusinessId}
        activeRole={activeRole}
      />
    </div>
  );
};
