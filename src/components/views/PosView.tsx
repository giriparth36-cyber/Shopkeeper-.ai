import React, {useMemo, useState} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {
  AlertTriangle,
  Banknote,
  BookOpenText,
  CreditCard,
  Database,
  FileText,
  MessageCircle,
  Mic,
  Minus,
  PackagePlus,
  Plus,
  Printer,
  QrCode,
  ReceiptText,
  Scale,
  ScanBarcode,
  Search,
  ShieldAlert,
  Split,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {loadSampleStoreData} from '../../db/demoData';
import {
  offlineDb,
  type BusinessRecord,
  type CustomerRecord,
  type PaymentSplitEntry,
  type ProductBatchRecord,
  type ProductRecord,
  type SaleItemRecord,
  type SaleRecord,
} from '../../db/offlineDb';
import {formatINR, type Language} from '../../i18n';
import {computeSellableStock} from '../../lib/inventoryEngine';
import {buildWhatsAppBillLink, generateInvoicePdf} from '../../lib/invoiceGenerator';
import {
  calculateBillSummary,
  completeOfflineSale,
  round2,
  validateCartStockGuard,
} from '../../lib/posCheckoutEngine';
import type {PosCartItem} from '../../types/cart';
import {LooseItemsPanel} from '../inventory/LooseItemsPanel';
import {QuickAddProductModal} from '../inventory/QuickAddProductModal';
import {AddCustomerModal} from '../khata/AddCustomerModal';
import {DynamicUpiQrCard} from '../pos/DynamicUpiQrCard';
import {SaleSuccessModal} from '../pos/SaleSuccessModal';
import {VoiceBillingPanel} from '../pos/VoiceBillingPanel';

interface PosViewProps {
  language: Language;
  actorName: string;
  activeBusinessId: string;
  activeBusiness: BusinessRecord | null;
  cart: PosCartItem[];
  onAddToCart: (item: PosCartItem) => void;
  onAddMultipleToCart: (items: PosCartItem[]) => void;
  onUpdateCartQty: (cartKey: string, delta: number) => void;
  onUpdateItemDiscount: (cartKey: string, discount: number) => void;
  onRemoveFromCart: (cartKey: string) => void;
  onClearCart: () => void;
  onOpenScanTab: () => void;
}

type PosEntryMode = 'catalog' | 'loose' | 'voice';
type PosPaymentMode = 'cash' | 'upi' | 'card' | 'khata' | 'split';

export const PosView: React.FC<PosViewProps> = ({
  language,
  actorName,
  activeBusinessId,
  activeBusiness,
  cart,
  onAddToCart,
  onAddMultipleToCart,
  onUpdateCartQty,
  onUpdateItemDiscount,
  onRemoveFromCart,
  onClearCart,
  onOpenScanTab,
}) => {
  const isHi = language === 'hi';

  const [entryMode, setEntryMode] = useState<PosEntryMode>('catalog');
  const [searchQuery, setSearchQuery] = useState('');
  const [billDiscountType, setBillDiscountType] = useState<'flat' | 'percent'>('flat');
  const [billDiscountInput, setBillDiscountInput] = useState('');
  const [paymentMode, setPaymentMode] = useState<PosPaymentMode>('cash');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [splitEntries, setSplitEntries] = useState<PaymentSplitEntry[]>([
    {mode: 'cash', amount: 0},
    {mode: 'upi', amount: 0},
  ]);

  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [completedReceipt, setCompletedReceipt] = useState<{
    sale: SaleRecord;
    items: SaleItemRecord[];
    syncTriggered: boolean;
  } | null>(null);

  const [addCustomerOpen, setAddCustomerOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);
  const [localUpiOverride, setLocalUpiOverride] = useState('');

  const data = useLiveQuery(async () => {
    const [products, batches, customers, recentSales, allSaleItems] = await Promise.all([
      offlineDb.products.orderBy('name').toArray(),
      offlineDb.product_batches.toArray(),
      offlineDb.customers.orderBy('name').toArray(),
      offlineDb.sales.orderBy('created_at').reverse().limit(10).toArray(),
      offlineDb.sale_items.toArray(),
    ]);
    return {products, batches, customers, recentSales, allSaleItems};
  }, []);

  const batchesByProduct = useMemo(() => {
    const map = new Map<string, ProductBatchRecord[]>();
    for (const batch of data?.batches ?? []) {
      const list = map.get(batch.product_id) ?? [];
      list.push(batch);
      map.set(batch.product_id, list);
    }
    return map;
  }, [data?.batches]);

  const saleItemsBySaleId = useMemo(() => {
    const map = new Map<string, SaleItemRecord[]>();
    for (const si of data?.allSaleItems ?? []) {
      const list = map.get(si.sale_id) ?? [];
      list.push(si);
      map.set(si.sale_id, list);
    }
    return map;
  }, [data?.allSaleItems]);

  const enrichedCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (data?.products ?? [])
      .map((product) => {
        const stock = computeSellableStock(
          product,
          batchesByProduct.get(product.product_id) ?? [],
        );
        return {product, sellableQty: stock.sellableQty, expiredQty: stock.expiredQty};
      })
      .filter(({product}) => {
        if (!q) return true;
        return (
          product.name.toLowerCase().includes(q) ||
          (product.name_hi?.toLowerCase().includes(q) ?? false) ||
          product.sku.toLowerCase().includes(q) ||
          (product.barcode?.toLowerCase().includes(q) ?? false) ||
          product.category.toLowerCase().includes(q)
        );
      });
  }, [data?.products, batchesByProduct, searchQuery]);

  // Calculate bill discount value from either flat ₹ or %
  const prelimSummary = useMemo(() => calculateBillSummary(cart, 0), [cart]);
  const computedBillDiscount = useMemo(() => {
    const val = Number(billDiscountInput);
    if (!Number.isFinite(val) || val <= 0) return 0;
    if (billDiscountType === 'percent') {
      const clampedPct = Math.min(100, val);
      return round2(((prelimSummary.grossSubtotal - prelimSummary.itemDiscountTotal) * clampedPct) / 100);
    }
    return round2(val);
  }, [billDiscountInput, billDiscountType, prelimSummary]);

  const billSummary = useMemo(
    () => calculateBillSummary(cart, computedBillDiscount),
    [cart, computedBillDiscount],
  );

  // Strict Stock Guard validation (live)
  const stockViolations = useMemo(() => {
    if (!data) return [];
    return validateCartStockGuard(cart, data.products, batchesByProduct);
  }, [cart, data, batchesByProduct]);

  const violatedProductIds = useMemo(
    () => new Set(stockViolations.map((v) => v.product_id)),
    [stockViolations],
  );

  const selectedCustomer: CustomerRecord | null = useMemo(() => {
    if (!selectedCustomerId || !data?.customers) return null;
    return data.customers.find((c) => c.customer_id === selectedCustomerId) ?? null;
  }, [selectedCustomerId, data?.customers]);

  const activeUpiId = activeBusiness?.upi_id?.trim() || localUpiOverride.trim();
  const storeDisplayName = activeBusiness?.name || 'StockSmart Store';

  const splitSum = useMemo(
    () => round2(splitEntries.reduce((sum, s) => sum + (Number(s.amount) || 0), 0)),
    [splitEntries],
  );
  const splitRemaining = round2(billSummary.grandTotal - splitSum);
  const splitUpiAmount = useMemo(
    () =>
      round2(
        splitEntries
          .filter((s) => s.mode === 'upi')
          .reduce((sum, s) => sum + (Number(s.amount) || 0), 0),
      ),
    [splitEntries],
  );
  const splitKhataAmount = useMemo(
    () =>
      round2(
        splitEntries
          .filter((s) => s.mode === 'khata')
          .reduce((sum, s) => sum + (Number(s.amount) || 0), 0),
      ),
    [splitEntries],
  );

  const requiresCustomer = paymentMode === 'khata' || (paymentMode === 'split' && splitKhataAmount > 0);
  const upiQrAmount =
    paymentMode === 'upi'
      ? billSummary.grandTotal
      : paymentMode === 'split' && splitUpiAmount > 0
        ? splitUpiAmount
        : 0;

  const handleSaveShopUpi = async (newUpiId: string) => {
    setLocalUpiOverride(newUpiId);
    if (activeBusiness?.id !== undefined) {
      await offlineDb.businesses.update(activeBusiness.id, {
        upi_id: newUpiId,
        updated_at: new Date().toISOString(),
      });
    }
  };

  const handleQuickTapProduct = (product: ProductRecord, sellableQty: number) => {
    if (sellableQty <= 0) return;
    onAddToCart({
      cart_key: product.product_id,
      product_id: product.product_id,
      name: product.name,
      unit: product.unit,
      qty: 1,
      unit_price: product.selling_price,
      gst_rate: product.gst_rate,
      is_loose_item: product.is_loose_item,
    });
  };

  // Support USB barcode scanners pressing Enter inside search input
  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const code = searchQuery.trim().toLowerCase();
    if (!code || !data?.products) return;
    const exact = data.products.find(
      (p) =>
        p.barcode?.trim().toLowerCase() === code || p.sku.trim().toLowerCase() === code,
    );
    if (exact) {
      e.preventDefault();
      const stock = computeSellableStock(exact, batchesByProduct.get(exact.product_id) ?? []);
      if (stock.sellableQty > 0) {
        handleQuickTapProduct(exact, stock.sellableQty);
        setSearchQuery('');
      }
    }
  };

  const handleSwitchPaymentMode = (mode: PosPaymentMode) => {
    setPaymentMode(mode);
    setCheckoutError(null);
    if (mode === 'split' && billSummary.grandTotal > 0) {
      const half = round2(Math.floor(billSummary.grandTotal / 2));
      const rest = round2(billSummary.grandTotal - half);
      setSplitEntries([
        {mode: 'cash', amount: half},
        {mode: 'upi', amount: rest},
      ]);
    }
  };

  const handleCompleteSale = async () => {
    setCheckoutError(null);
    if (cart.length === 0) return;
    if (stockViolations.length > 0) {
      setCheckoutError(
        `Strict Stock Guard blocked checkout: reduce quantity for ${stockViolations[0].product_name} (only ${stockViolations[0].sellable_qty} ${stockViolations[0].unit} non-expired stock).`,
      );
      return;
    }
    if (requiresCustomer && !selectedCustomer) {
      setCheckoutError(
        isHi
          ? 'उधार (Khata) के लिए ग्राहक चुनें या नया ग्राहक जोड़ें।'
          : 'Please select or add a Customer for Credit (Udhaar) payment.',
      );
      return;
    }

    setCheckoutBusy(true);
    try {
      const res = await completeOfflineSale({
        businessId: activeBusinessId,
        items: cart,
        billDiscount: computedBillDiscount,
        paymentMode,
        paymentSplits: paymentMode === 'split' ? splitEntries : undefined,
        customer: selectedCustomer,
        actorName,
      });

      onClearCart();
      setBillDiscountInput('');
      setPaymentMode('cash');
      setSelectedCustomerId('');
      setCompletedReceipt({
        sale: res.sale,
        items: res.saleItems,
        syncTriggered: res.syncTriggered,
      });
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'Checkout failed.');
    } finally {
      setCheckoutBusy(false);
    }
  };

  if (data === undefined) {
    return (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="h-[460px] animate-pulse rounded-2xl border border-slate-200 bg-white lg:col-span-7" />
        <div className="h-[460px] animate-pulse rounded-2xl border border-slate-200 bg-white lg:col-span-5" />
      </div>
    );
  }

  const canCompleteSale =
    cart.length > 0 &&
    stockViolations.length === 0 &&
    !checkoutBusy &&
    (!requiresCustomer || Boolean(selectedCustomer)) &&
    (paymentMode !== 'split' || Math.abs(splitRemaining) <= 0.05);

  return (
    <div className="space-y-6">
      {/* Main 2-Column Offline-First POS Workspace */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN (7 cols): Fast Item Entry (Catalog, Loose Items, Voice Billing, Barcode Scan) */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 lg:col-span-7">
          {/* Entry Mode Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1">
              {(
                [
                  {id: 'catalog' as const, icon: Search, label: isHi ? 'खोज / आइटम' : 'Quick Search'},
                  {id: 'loose' as const, icon: Scale, label: isHi ? 'खुले आइटम' : 'Loose Items'},
                  {id: 'voice' as const, icon: Mic, label: isHi ? 'वॉइस बिल' : 'Voice Bill'},
                ]
              ).map((tab) => {
                const Icon = tab.icon;
                const active = entryMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setEntryMode(tab.id)}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      active ? 'bg-white text-[#0F172A] shadow-xs' : 'text-slate-600 hover:text-[#0F172A]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onOpenScanTab}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:border-[#2563EB] hover:bg-blue-50 hover:text-[#2563EB] whitespace-nowrap"
            >
              <ScanBarcode className="h-4 w-4 text-[#2563EB]" />
              <span>{isHi ? 'कैमरा स्कैन' : 'Barcode Scan'}</span>
            </button>
          </div>

          {/* Empty Inventory Prompt */}
          {data.products.length === 0 ? (
            <div className="py-12 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-[#2563EB]">
                <ReceiptText className="h-6 w-6" />
              </div>
              <h3 className="mt-3 font-display text-base font-bold text-[#0F172A]">
                {isHi ? 'बिलिंग शुरू करने के लिए आइटम जोड़ें' : 'Add Products to Start Billing'}
              </h3>
              <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500">
                {isHi
                  ? 'सैंपल किराना डेटा लोड करें या Quick Add से अपना पहला प्रोडक्ट जोड़ें।'
                  : 'Load Sample Store Data to test Voice Billing, Loose Items & UPI QR, or add your first product.'}
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                <button
                  type="button"
                  disabled={loadingSample}
                  onClick={async () => {
                    setLoadingSample(true);
                    try {
                      await loadSampleStoreData();
                    } finally {
                      setLoadingSample(false);
                    }
                  }}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                >
                  <Database className="h-4 w-4" />
                  {loadingSample
                    ? isHi
                      ? 'लोड हो रहा है…'
                      : 'Loading…'
                    : isHi
                      ? 'सैंपल स्टोर डेटा लोड करें'
                      : 'Load Sample Store Data'}
                </button>
                <button
                  type="button"
                  onClick={() => setQuickAddOpen(true)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-50"
                >
                  <PackagePlus className="h-4 w-4 text-[#2563EB]" />
                  {isHi ? 'नया प्रोडक्ट जोड़ें' : 'Quick Add Product'}
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-4">
              {/* ENTRY MODE 1: Instant Search & Quick Tap Catalog */}
              {entryMode === 'catalog' && (
                <div className="space-y-4">
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onKeyDown={handleSearchKeyDown}
                      placeholder={
                        isHi
                          ? 'प्रोडक्ट नाम, बारकोड (USB स्कैनर Enter), या SKU खोजें…'
                          : 'Search name, SKU, or scan barcode with USB scanner (press Enter)…'
                      }
                      className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pr-3 pl-10 text-sm text-[#0F172A] focus:border-[#2563EB] focus:bg-white focus:outline-none"
                    />
                  </div>

                  {enrichedCatalog.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-500">
                      {isHi ? 'कोई मेल खाता आइटम नहीं मिला।' : 'No products match your search.'}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {enrichedCatalog.map(({product, sellableQty, expiredQty}) => {
                        const outOfStock = sellableQty <= 0;
                        const lowStock = !outOfStock && sellableQty <= product.min_stock_alert;
                        return (
                          <button
                            key={product.product_id}
                            type="button"
                            disabled={outOfStock}
                            onClick={() => handleQuickTapProduct(product, sellableQty)}
                            className={`flex min-h-[76px] items-center justify-between gap-3 rounded-xl border p-3 text-left transition-colors ${
                              outOfStock
                                ? 'cursor-not-allowed border-slate-100 bg-slate-50 opacity-60'
                                : 'border-slate-200 bg-white hover:border-[#2563EB] hover:bg-blue-50/40 active:scale-[0.99]'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-sm font-semibold text-[#0F172A]">
                                {product.name}
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-slate-500">
                                <span
                                  className={`font-mono font-semibold tabular-nums ${
                                    outOfStock
                                      ? 'text-red-600'
                                      : lowStock
                                        ? 'text-[#F59E0B]'
                                        : 'text-[#10B981]'
                                  }`}
                                >
                                  {outOfStock
                                    ? isHi
                                      ? 'स्टॉक खत्म'
                                      : 'Out of stock'
                                    : `${sellableQty} ${product.unit}`}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>GST {product.gst_rate}%</span>
                                {expiredQty > 0 && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="text-red-600">{expiredQty} exp excl.</span>
                                  </>
                                )}
                              </div>
                            </div>

                            <div className="shrink-0 text-right">
                              <div className="font-mono text-sm font-bold text-[#0F172A] tabular-nums">
                                {formatINR(product.selling_price)}
                              </div>
                              <div className="text-[11px] text-slate-400">/{product.unit}</div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* ENTRY MODE 2: Loose Items Quick Tap Grid & Price-to-Weight Calculator */}
              {entryMode === 'loose' && (
                <LooseItemsPanel
                  products={data.products}
                  batchesByProduct={batchesByProduct}
                  language={language}
                  onAddToCart={onAddToCart}
                  onQuickAdd={() => setQuickAddOpen(true)}
                />
              )}

              {/* ENTRY MODE 3: Hinglish / English Voice Billing */}
              {entryMode === 'voice' && (
                <VoiceBillingPanel
                  products={data.products}
                  batchesByProduct={batchesByProduct}
                  language={language}
                  onAddItemsToCart={onAddMultipleToCart}
                />
              )}
            </div>
          )}
        </section>

        {/* RIGHT COLUMN (5 cols): Live Bill, Discounts, GST Split, Stock Guard, Payment & UPI QR */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 lg:col-span-5">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
            <div>
              <h2 className="font-display text-base font-bold text-[#0F172A]">
                {isHi ? 'वर्तमान POS बिल' : 'Current POS Bill'}
              </h2>
              <p className="text-xs text-slate-500">
                {cart.length}{' '}
                {cart.length === 1 ? (isHi ? 'आइटम' : 'line item') : isHi ? 'आइटम' : 'line items'} ·{' '}
                FEFO auto-deduction
              </p>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={onClearCart}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-500 hover:bg-red-50 hover:text-red-600"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {isHi ? 'खाली करें' : 'Clear'}
              </button>
            )}
          </div>

          {/* STRICT STOCK GUARD ALERT */}
          {stockViolations.length > 0 && (
            <div
              role="alert"
              className="mt-3.5 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900"
            >
              <div className="flex items-center gap-1.5 font-bold text-red-700">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>
                  {isHi
                    ? 'स्टॉक गार्ड: एक्सपायर रहित स्टॉक से ज़्यादा मात्रा'
                    : 'Strict Stock Guard: Requested qty exceeds sellable stock'}
                </span>
              </div>
              <ul className="mt-1.5 space-y-1 font-mono text-[11px] tabular-nums">
                {stockViolations.map((v) => (
                  <li key={v.product_id}>
                    {v.product_name}: requested {v.requested_qty} {v.unit}, available{' '}
                    {v.sellable_qty} {v.unit}
                    {v.expired_qty > 0 ? ` (${v.expired_qty} expired excluded)` : ''}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Cart Items List */}
          {cart.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-slate-500">
                {isHi
                  ? 'बिल अभी खाली है। बाईं ओर से आइटम टैप करें, बोलें या स्कैन करें।'
                  : 'Bill is empty. Tap items, use Voice Bill, or scan a barcode to start.'}
              </p>
            </div>
          ) : (
            <ul className="mt-2 max-h-[280px] divide-y divide-slate-100 overflow-y-auto pr-1">
              {billSummary.lines.map((line) => {
                const {item} = line;
                const isViolated = violatedProductIds.has(item.product_id);
                return (
                  <li
                    key={item.cart_key}
                    className={`py-3 ${isViolated ? 'rounded-lg bg-red-50/70 px-2' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-sm font-semibold text-[#0F172A]">
                          <span className="truncate">{item.name}</span>
                          {isViolated && (
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-red-600" />
                          )}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                          {item.is_loose_item && item.display_weight
                            ? `${item.display_weight} @ ${formatINR(item.unit_price)}/${item.unit}`
                            : `${item.qty} × ${formatINR(item.unit_price)}`}
                          {item.gst_rate > 0 ? ` · GST ${item.gst_rate}%` : ''}
                        </div>
                      </div>

                      <div className="text-right font-mono text-sm font-bold text-[#0F172A] tabular-nums">
                        {formatINR(line.lineTotal)}
                      </div>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {!item.is_loose_item && (
                          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50">
                            <button
                              type="button"
                              aria-label="Decrease quantity"
                              onClick={() => onUpdateCartQty(item.cart_key, -1)}
                              className="flex h-8 w-8 items-center justify-center text-slate-600 hover:text-[#0F172A]"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="min-w-[26px] text-center font-mono text-xs font-bold tabular-nums">
                              {item.qty}
                            </span>
                            <button
                              type="button"
                              aria-label="Increase quantity"
                              onClick={() => onUpdateCartQty(item.cart_key, 1)}
                              className="flex h-8 w-8 items-center justify-center text-slate-600 hover:text-[#0F172A]"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}

                        {/* Per-item ₹ discount input */}
                        <label className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                          <span>Disc ₹</span>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={item.item_discount ? String(item.item_discount) : ''}
                            onChange={(e) =>
                              onUpdateItemDiscount(item.cart_key, Math.max(0, Number(e.target.value) || 0))
                            }
                            placeholder="0"
                            className="h-8 w-16 rounded-lg border border-slate-200 bg-white px-2 font-mono text-xs text-[#0F172A] tabular-nums focus:border-[#2563EB] focus:outline-none"
                          />
                        </label>
                      </div>

                      <button
                        type="button"
                        aria-label={`Remove ${item.name}`}
                        onClick={() => onRemoveFromCart(item.cart_key)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {/* Bill Discount + Tax & Totals Breakdown */}
          {cart.length > 0 && (
            <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
              {/* Bill Discount Input */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-600">
                  {isHi ? 'बिल डिस्काउंट' : 'Bill Discount'}
                </span>
                <div className="flex items-center gap-1.5">
                  <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
                    <button
                      type="button"
                      onClick={() => setBillDiscountType('flat')}
                      className={`rounded-md px-2 py-1 text-xs font-semibold ${
                        billDiscountType === 'flat' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-slate-500'
                      }`}
                    >
                      ₹
                    </button>
                    <button
                      type="button"
                      onClick={() => setBillDiscountType('percent')}
                      className={`rounded-md px-2 py-1 text-xs font-semibold ${
                        billDiscountType === 'percent' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-slate-500'
                      }`}
                    >
                      %
                    </button>
                  </div>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={billDiscountInput}
                    onChange={(e) => setBillDiscountInput(e.target.value)}
                    placeholder="0"
                    className="h-9 w-24 rounded-lg border border-slate-200 px-2.5 text-right font-mono text-xs text-[#0F172A] tabular-nums focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
              </div>

              {/* Financial Summary */}
              <div className="space-y-1.5 rounded-xl bg-slate-50 p-3.5 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>{isHi ? 'सबटोटल' : 'Subtotal'}</span>
                  <span className="font-mono font-medium text-[#0F172A] tabular-nums">
                    {formatINR(billSummary.grossSubtotal)}
                  </span>
                </div>
                {billSummary.totalDiscount > 0 && (
                  <div className="flex justify-between text-[#10B981]">
                    <span>{isHi ? 'कुल छूट (Discount)' : 'Total Discount'}</span>
                    <span className="font-mono font-semibold tabular-nums">
                      -{formatINR(billSummary.totalDiscount)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-slate-600">
                  <span>CGST</span>
                  <span className="font-mono tabular-nums">{formatINR(billSummary.cgstAmount)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>SGST</span>
                  <span className="font-mono tabular-nums">{formatINR(billSummary.sgstAmount)}</span>
                </div>
                <div className="flex items-baseline justify-between border-t border-slate-200 pt-2">
                  <span className="font-display text-sm font-bold text-[#0F172A]">
                    {isHi ? 'कुल देय राशि' : 'Grand Total'}
                  </span>
                  <span className="font-mono text-xl font-bold text-[#0F172A] tabular-nums">
                    {formatINR(billSummary.grandTotal)}
                  </span>
                </div>
              </div>

              {/* Customer Selector (Required for Credit/Udhaar) */}
              <div>
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700">
                    {isHi ? 'ग्राहक चुनें' : 'Customer'}{' '}
                    {requiresCustomer && <span className="text-red-600">* (Required for Khata)</span>}
                  </label>
                  <button
                    type="button"
                    onClick={() => setAddCustomerOpen(true)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    {isHi ? 'नया ग्राहक' : 'Add Customer'}
                  </button>
                </div>
                <select
                  value={selectedCustomerId}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                  className={`mt-1 min-h-[42px] w-full rounded-xl border bg-white px-3 py-2 text-xs font-medium text-[#0F172A] focus:border-[#2563EB] focus:outline-none ${
                    requiresCustomer && !selectedCustomer ? 'border-amber-400 bg-amber-50/40' : 'border-slate-200'
                  }`}
                >
                  <option value="">
                    {isHi ? 'वॉक-इन ग्राहक (Walk-in Customer)' : 'Walk-in Customer'}
                  </option>
                  {data.customers.map((c) => (
                    <option key={c.customer_id} value={c.customer_id}>
                      {c.name} ({c.phone}) · Udhaar {formatINR(c.khata_balance)}
                    </option>
                  ))}
                </select>
              </div>

              {/* Payment Modes */}
              <div>
                <div className="text-xs font-semibold text-slate-700">
                  {isHi ? 'पेमेंट मोड चुनें' : 'Payment Mode'}
                </div>
                <div className="mt-1.5 grid grid-cols-5 gap-1.5">
                  {(
                    [
                      {id: 'cash' as const, icon: Banknote, label: 'Cash'},
                      {id: 'upi' as const, icon: QrCode, label: 'UPI'},
                      {id: 'card' as const, icon: CreditCard, label: 'Card'},
                      {id: 'khata' as const, icon: BookOpenText, label: 'Khata'},
                      {id: 'split' as const, icon: Split, label: 'Split'},
                    ]
                  ).map((mode) => {
                    const Icon = mode.icon;
                    const active = paymentMode === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => handleSwitchPaymentMode(mode.id)}
                        className={`flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl border px-1 py-1.5 text-[11px] font-semibold transition-colors ${
                          active
                            ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>{mode.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Split Payment Builder */}
              {paymentMode === 'split' && (
                <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#0F172A]">
                      {isHi ? 'स्प्लिट पेमेंट विभाजन' : 'Split Payment Breakdown'}
                    </span>
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums ${
                        Math.abs(splitRemaining) <= 0.05 ? 'text-[#10B981]' : 'text-amber-700'
                      }`}
                    >
                      {Math.abs(splitRemaining) <= 0.05
                        ? 'Balanced'
                        : `Remaining: ${formatINR(splitRemaining)}`}
                    </span>
                  </div>

                  {splitEntries.map((entry, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <select
                        value={entry.mode}
                        onChange={(e) => {
                          const nextMode = e.target.value as PaymentSplitEntry['mode'];
                          setSplitEntries((prev) =>
                            prev.map((item, i) => (i === idx ? {...item, mode: nextMode} : item)),
                          );
                        }}
                        className="min-h-[40px] w-28 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-[#0F172A]"
                      >
                        <option value="cash">Cash</option>
                        <option value="upi">UPI</option>
                        <option value="card">Card</option>
                        <option value="khata">Khata</option>
                      </select>

                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={entry.amount ? String(entry.amount) : ''}
                        onChange={(e) => {
                          const nextVal = Math.max(0, Number(e.target.value) || 0);
                          setSplitEntries((prev) =>
                            prev.map((item, i) => (i === idx ? {...item, amount: nextVal} : item)),
                          );
                        }}
                        placeholder="0.00"
                        className="min-h-[40px] flex-1 rounded-xl border border-slate-200 bg-white px-3 text-right font-mono text-sm tabular-nums"
                      />

                      {splitEntries.length > 2 && (
                        <button
                          type="button"
                          onClick={() =>
                            setSplitEntries((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label="Remove split leg"
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    {splitEntries.length < 4 && (
                      <button
                        type="button"
                        onClick={() =>
                          setSplitEntries((prev) => [
                            ...prev,
                            {mode: 'card', amount: Math.max(0, splitRemaining)},
                          ])
                        }
                        className="text-xs font-semibold text-[#2563EB] hover:underline"
                      >
                        + Add Split Mode
                      </button>
                    )}

                    {Math.abs(splitRemaining) > 0.05 && splitEntries.length >= 2 && (
                      <button
                        type="button"
                        onClick={() => {
                          const lastIdx = splitEntries.length - 1;
                          const sumOthers = splitEntries
                            .slice(0, lastIdx)
                            .reduce((s, e) => s + e.amount, 0);
                          const nextLast = round2(Math.max(0, billSummary.grandTotal - sumOthers));
                          setSplitEntries((prev) =>
                            prev.map((e, i) => (i === lastIdx ? {...e, amount: nextLast} : e)),
                          );
                        }}
                        className="text-xs font-semibold text-slate-700 hover:underline"
                      >
                        Auto-balance last field
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Live Dynamic UPI QR Code (for UPI or Split containing UPI) */}
              {upiQrAmount > 0 && (
                <DynamicUpiQrCard
                  upiId={activeUpiId}
                  businessName={storeDisplayName}
                  amount={upiQrAmount}
                  note="POS Counter Bill"
                  language={language}
                  onSaveUpiId={handleSaveShopUpi}
                />
              )}

              {/* Khata Preview Notice */}
              {requiresCustomer && selectedCustomer && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
                  <span className="font-semibold">{selectedCustomer.name}</span> — New Udhaar
                  balance will be{' '}
                  <span className="font-mono font-bold tabular-nums">
                    {formatINR(
                      selectedCustomer.khata_balance +
                        (paymentMode === 'khata' ? billSummary.grandTotal : splitKhataAmount),
                    )}
                  </span>
                </div>
              )}

              {checkoutError && (
                <div
                  role="alert"
                  className="rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
                >
                  {checkoutError}
                </div>
              )}

              {/* Primary Complete Sale CTA */}
              <button
                type="button"
                disabled={!canCompleteSale}
                onClick={() => void handleCompleteSale()}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <ReceiptText className="h-4 w-4" />
                <span>
                  {checkoutBusy
                    ? isHi
                      ? 'बिल बन रहा है…'
                      : 'Completing Sale…'
                    : `${isHi ? 'बिल पूरा करें' : 'Complete Sale'} · ${formatINR(billSummary.grandTotal)}`}
                </span>
              </button>
            </div>
          )}
        </section>
      </div>

      {/* Recent Completed Bills (Offline PDF Reprint & WhatsApp Resend) */}
      {data.recentSales.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-[#0F172A]">
                {isHi ? 'हाल के POS बिल (PDF / WhatsApp)' : 'Recent POS Bills (PDF & WhatsApp)'}
              </h3>
              <p className="text-xs text-slate-500">
                {isHi
                  ? 'किसी भी बिल की 80mm थर्मल, A4 GST PDF डाउनलोड करें या WhatsApp पर भेजें।'
                  : 'Reprint 80mm Thermal PDF, A4 GST Invoice, or share via WhatsApp anytime offline.'}
              </p>
            </div>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="py-2.5 pr-4">{isHi ? 'इनवॉइस / ग्राहक' : 'Invoice / Customer'}</th>
                  <th className="px-3 py-2.5">{isHi ? 'पेमेंट' : 'Payment'}</th>
                  <th className="px-3 py-2.5 text-right">{isHi ? 'राशि' : 'Total'}</th>
                  <th className="py-2.5 pl-3 text-right">{isHi ? 'इनवॉइस शेयर' : 'Invoice Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.recentSales.map((sale) => {
                  const items = saleItemsBySaleId.get(sale.sale_id) ?? [];
                  const waLink = buildWhatsAppBillLink({
                    phone: sale.customer_phone,
                    businessName: storeDisplayName,
                    gstin: activeBusiness?.gstin,
                    upiId: activeUpiId,
                    sale,
                    items,
                  });
                  return (
                    <tr key={sale.sale_id} className="hover:bg-slate-50/70">
                      <td className="py-3 pr-4">
                        <div className="font-mono text-xs font-bold text-[#0F172A]">
                          {sale.invoice_number}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500">
                          {sale.customer_name ?? 'Walk-in Customer'} ·{' '}
                          {new Date(sale.created_at).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-xs font-semibold text-slate-700 uppercase">
                        {sale.payment_mode}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-sm font-bold text-[#0F172A] tabular-nums whitespace-nowrap">
                        {formatINR(sale.total_amount)}
                      </td>
                      <td className="py-3 pl-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            title="Thermal 80mm PDF"
                            onClick={() =>
                              generateInvoicePdf({
                                format: 'thermal80',
                                business: activeBusiness,
                                sale,
                                items,
                              })
                            }
                            className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Printer className="h-3.5 w-3.5 text-[#2563EB]" />
                            <span className="hidden sm:inline">80mm</span>
                          </button>
                          <button
                            type="button"
                            title="A4 GST Invoice PDF"
                            onClick={() =>
                              generateInvoicePdf({
                                format: 'a4',
                                business: activeBusiness,
                                sale,
                                items,
                              })
                            }
                            className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <FileText className="h-3.5 w-3.5 text-[#2563EB]" />
                            <span className="hidden sm:inline">A4</span>
                          </button>
                          <a
                            href={waLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Send WhatsApp Digital Bill"
                            className="inline-flex h-9 items-center gap-1 rounded-lg bg-emerald-50 px-2.5 text-xs font-semibold text-[#10B981] hover:bg-emerald-100"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">WhatsApp</span>
                          </a>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Modals */}
      <SaleSuccessModal
        open={Boolean(completedReceipt)}
        onClose={() => setCompletedReceipt(null)}
        sale={completedReceipt?.sale ?? null}
        saleItems={completedReceipt?.items ?? []}
        business={activeBusiness}
        syncTriggered={completedReceipt?.syncTriggered ?? false}
        language={language}
      />

      <AddCustomerModal
        open={addCustomerOpen}
        onClose={() => setAddCustomerOpen(false)}
        language={language}
        actorName={actorName}
        onSaved={(saved) => setSelectedCustomerId(saved.customer_id)}
      />

      <QuickAddProductModal
        open={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
        language={language}
        actorName={actorName}
        activeBusinessId={activeBusinessId}
      />
    </div>
  );
};
