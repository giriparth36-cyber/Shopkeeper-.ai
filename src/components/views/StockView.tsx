import React, {useMemo, useState} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Database,
  Edit3,
  History,
  Package,
  PackagePlus,
  RotateCcw,
  Scale,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {loadSampleStoreData} from '../../db/demoData';
import {
  enqueueSyncMutation,
  offlineDb,
  recordAuditLog,
  type ProductBatchRecord,
  type ProductRecord,
  type TeamRole,
} from '../../db/offlineDb';
import {formatINR, type Language} from '../../i18n';
import {isSafeLogoDataUrl} from '../../lib/categoryDefaults';
import {computeSellableStock} from '../../lib/inventoryEngine';
import {getRolePermissions} from '../../lib/rbac';
import type {PosCartItem} from '../../types/cart';
import {CustomerReturnModal} from '../inventory/CustomerReturnModal';
import {LooseItemsPanel} from '../inventory/LooseItemsPanel';
import {QuickAddProductModal} from '../inventory/QuickAddProductModal';
import {StockAdjustmentModal} from '../inventory/StockAdjustmentModal';

interface StockViewProps {
  language: Language;
  actorName: string;
  activeBusinessId: string;
  activeRole?: TeamRole;
  enableBatchExpiry: boolean;
  onAddToCart: (item: PosCartItem) => void;
  onOpenBatchesTab?: () => void;
}

type StockSubTab = 'catalog' | 'loose' | 'ledger';
type StockFilter = 'all' | 'low' | 'out' | 'loose';

export const StockView: React.FC<StockViewProps> = ({
  language,
  actorName,
  activeBusinessId,
  activeRole = 'owner',
  enableBatchExpiry,
  onAddToCart,
  onOpenBatchesTab,
}) => {
  const isHi = language === 'hi';
  const perms = getRolePermissions(activeRole);

  const [subTab, setSubTab] = useState<StockSubTab>('catalog');
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<StockFilter>('all');

  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductRecord | null>(null);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjustProductId, setAdjustProductId] = useState<string | undefined>(undefined);
  const [returnOpen, setReturnOpen] = useState(false);
  const [returnProductId, setReturnProductId] = useState<string | undefined>(undefined);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [loadingSample, setLoadingSample] = useState(false);

  const data = useLiveQuery(async () => {
    const [products, batches, movements, returns] = await Promise.all([
      offlineDb.products.orderBy('name').toArray(),
      offlineDb.product_batches.toArray(),
      offlineDb.stock_movements.orderBy('created_at').reverse().limit(30).toArray(),
      offlineDb.product_returns.orderBy('created_at').reverse().limit(30).toArray(),
    ]);
    return {products, batches, movements, returns};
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

  const enrichedProducts = useMemo(() => {
    return (data?.products ?? []).map((product) => {
      const stockInfo = computeSellableStock(
        product,
        batchesByProduct.get(product.product_id) ?? [],
      );
      return {
        product,
        sellableQty: stockInfo.sellableQty,
        expiredQty: stockInfo.expiredQty,
        hasBatches: stockInfo.hasBatches,
        isOut: stockInfo.sellableQty <= 0,
        isLow: stockInfo.sellableQty > 0 && stockInfo.sellableQty <= product.min_stock_alert,
      };
    });
  }, [data?.products, batchesByProduct]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedProducts.filter((entry) => {
      if (filter === 'low' && !entry.isLow) return false;
      if (filter === 'out' && !entry.isOut) return false;
      if (filter === 'loose' && !entry.product.is_loose_item) return false;
      if (!q) return true;
      return (
        entry.product.name.toLowerCase().includes(q) ||
        (entry.product.name_hi?.toLowerCase().includes(q) ?? false) ||
        entry.product.sku.toLowerCase().includes(q) ||
        (entry.product.barcode?.toLowerCase().includes(q) ?? false) ||
        entry.product.category.toLowerCase().includes(q) ||
        (entry.product.brand?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [enrichedProducts, searchQuery, filter]);

  const showNotice = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const handleDeleteProduct = async (product: ProductRecord) => {
    if (!perms.canAdjustOrDeleteStock) return;
    if (product.id === undefined) return;
    await offlineDb.products.delete(product.id);
    await enqueueSyncMutation({
      entity_type: 'products',
      action: 'delete',
      payload: {product_id: product.product_id, name: product.name},
      is_demo: product.is_demo ?? false,
    });
    await recordAuditLog({
      actor_name: actorName,
      actor_role: 'owner',
      action: 'DELETE_PRODUCT',
      entity_type: 'products',
      entity_id: product.product_id,
      summary: `Deleted product ${product.name}`,
      is_demo: product.is_demo ?? false,
    });
    setConfirmDeleteId(null);
    showNotice(isHi ? `${product.name} हटाया गया` : `Removed ${product.name}`);
  };

  const handleQuickAddCart = (product: ProductRecord, sellableQty: number) => {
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
    showNotice(
      isHi ? `${product.name} POS कार्ट में जोड़ा गया` : `Added ${product.name} to POS Cart`,
    );
  };

  // Loading state
  if (data === undefined) {
    return (
      <div className="space-y-4">
        <div className="h-10 w-64 animate-pulse rounded-xl bg-slate-200" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          ))}
        </div>
        <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      </div>
    );
  }

  const totalSellableValue = enrichedProducts.reduce(
    (sum, item) => sum + item.sellableQty * item.product.purchase_price,
    0,
  );
  const lowCount = enrichedProducts.filter((e) => e.isLow).length;
  const outCount = enrichedProducts.filter((e) => e.isOut).length;

  return (
    <div className="space-y-6">
      {/* Header & Action Toolbar */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#0F172A]">
            {isHi ? 'स्मार्ट स्टॉक और इन्वेंटरी' : 'Smart Inventory & Stock'}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {isHi
              ? 'तेज़ 4-फील्ड प्रोडक्ट एंट्री, खुले आइटम, एडजस्टमेंट और एक्सपायरी-प्रूफ बेचने योग्य स्टॉक।'
              : 'Zero-overwhelm Quick Add, Loose Items calculator, stock adjustments, and expiry-excluded sellable stock.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {perms.canEditPurchasePrice && (
            <button
              type="button"
              onClick={() => {
                setEditingProduct(null);
                setQuickAddOpen(true);
              }}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] whitespace-nowrap"
            >
              <PackagePlus className="h-4 w-4 shrink-0" />
              <span>{isHi ? 'प्रोडक्ट जोड़ें' : 'Quick Add Product'}</span>
            </button>
          )}

          {data.products.length > 0 && perms.canAdjustOrDeleteStock && (
            <>
              <button
                type="button"
                onClick={() => {
                  setAdjustProductId(undefined);
                  setAdjustOpen(true);
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-50 whitespace-nowrap"
              >
                <SlidersHorizontal className="h-4 w-4 text-[#F59E0B]" />
                <span>{isHi ? 'एडजस्ट करें' : 'Adjust Stock'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setReturnProductId(undefined);
                  setReturnOpen(true);
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-50 whitespace-nowrap"
              >
                <RotateCcw className="h-4 w-4 text-[#2563EB]" />
                <span>{isHi ? 'कस्टमर रिटर्न' : 'Customer Return'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-xs text-slate-500">{isHi ? 'कुल आइटम' : 'Total SKUs'}</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#0F172A] tabular-nums">
            {data.products.length}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-xs text-slate-500">{isHi ? 'कम स्टॉक अलर्ट' : 'Low Stock'}</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#F59E0B] tabular-nums">
            {lowCount}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-xs text-slate-500">{isHi ? 'स्टॉक खत्म' : 'Out of Stock'}</div>
          <div className="mt-1 font-mono text-2xl font-bold text-red-600 tabular-nums">
            {outCount}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-xs text-slate-500">
            {isHi ? 'बेचने योग्य स्टॉक मूल्य' : 'Sellable Cost Value'}
          </div>
          <div className="mt-1 font-mono text-xl font-bold text-[#10B981] tabular-nums sm:text-2xl">
            {perms.canEditPurchasePrice ? formatINR(totalSellableValue) : 'Restricted'}
          </div>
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

      {/* Sub-Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setSubTab('catalog')}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              subTab === 'catalog'
                ? 'bg-white text-[#0F172A] shadow-xs'
                : 'text-slate-600 hover:text-[#0F172A]'
            }`}
          >
            <Package className="h-3.5 w-3.5" />
            <span>{isHi ? 'सभी आइटम' : 'All Stock'}</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('loose')}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              subTab === 'loose'
                ? 'bg-white text-[#0F172A] shadow-xs'
                : 'text-slate-600 hover:text-[#0F172A]'
            }`}
          >
            <Scale className="h-3.5 w-3.5" />
            <span>{isHi ? 'खुले आइटम (₹→वज़न)' : 'Loose Items (₹→Weight)'}</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('ledger')}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              subTab === 'ledger'
                ? 'bg-white text-[#0F172A] shadow-xs'
                : 'text-slate-600 hover:text-[#0F172A]'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            <span>{isHi ? 'एडजस्टमेंट और रिटर्न' : 'Adjustments & Returns'}</span>
          </button>
        </div>

        {enableBatchExpiry && onOpenBatchesTab && (
          <button
            type="button"
            onClick={onOpenBatchesTab}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100 whitespace-nowrap"
          >
            <CalendarClock className="h-3.5 w-3.5 text-[#F59E0B]" />
            <span>{isHi ? 'बैच और एक्सपायरी डैशबोर्ड' : 'Batches & Expiry Dashboard'}</span>
          </button>
        )}
      </div>

      {/* SUB-TAB 1: All Stock CRUD & Search */}
      {subTab === 'catalog' && (
        <>
          {data.products.length === 0 ? (
            <section className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-[#2563EB]">
                <Package className="h-6 w-6" />
              </div>
              <h3 className="mt-4 font-display text-lg font-bold text-[#0F172A]">
                {isHi ? 'आपका स्टॉक अभी खाली है' : 'Your Inventory is Empty'}
              </h3>
              <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
                {isHi
                  ? 'सिर्फ 4 फील्ड भरकर पहला प्रोडक्ट जोड़ें, या किराना सैंपल डेटा लोड करें।'
                  : 'Add your first product in seconds with just 4 fields, or load sample Kirana inventory to explore.'}
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setEditingProduct(null);
                    setQuickAddOpen(true);
                  }}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1D4ED8]"
                >
                  <PackagePlus className="h-4 w-4" />
                  {isHi ? 'पहला प्रोडक्ट जोड़ें' : 'Quick Add Product'}
                </button>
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
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-[#0F172A] hover:bg-slate-50"
                >
                  <Database className="h-4 w-4 text-slate-500" />
                  {loadingSample
                    ? isHi
                      ? 'लोड हो रहा है…'
                      : 'Loading…'
                    : isHi
                      ? 'सैंपल डेटा लोड करें'
                      : 'Load Sample Store Data'}
                </button>
              </div>
            </section>
          ) : (
            <section className="rounded-2xl border border-slate-200 bg-white">
              {/* Instant Search + Filter Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
                <div className="relative min-w-[220px] flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      isHi
                        ? 'नाम, बारकोड, SKU या कैटेगरी से खोजें…'
                        : 'Search by name, barcode, SKU, or category…'
                    }
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pr-3 pl-10 text-sm text-[#0F172A] focus:border-[#2563EB] focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1">
                  {(
                    [
                      {id: 'all', label: isHi ? 'सभी' : 'All'},
                      {id: 'low', label: `${isHi ? 'कम स्टॉक' : 'Low'} (${lowCount})`},
                      {id: 'out', label: `${isHi ? 'खत्म' : 'Out'} (${outCount})`},
                      {id: 'loose', label: isHi ? 'खुले आइटम' : 'Loose'},
                    ] as const
                  ).map((btn) => (
                    <button
                      key={btn.id}
                      type="button"
                      onClick={() => setFilter(btn.id)}
                      className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                        filter === btn.id
                          ? 'bg-white text-[#0F172A] shadow-xs'
                          : 'text-slate-600 hover:text-[#0F172A]'
                      }`}
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Products Table */}
              {filteredProducts.length === 0 ? (
                <div className="px-6 py-10 text-center text-sm text-slate-500">
                  {isHi ? 'खोज से मेल खाता कोई प्रोडक्ट नहीं मिला।' : 'No matching products found.'}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                        <th className="px-4 py-3">{isHi ? 'प्रोडक्ट' : 'Product'}</th>
                        <th className="px-3 py-3 text-right">{isHi ? 'खरीद / बिक्री' : 'Buy / Sell'}</th>
                        <th className="px-3 py-3 text-right">{isHi ? 'बेचने योग्य स्टॉक' : 'Sellable Stock'}</th>
                        <th className="px-4 py-3 text-right">{isHi ? 'एक्शन' : 'Actions'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredProducts.map(
                        ({product, sellableQty, expiredQty, isLow, isOut}) => (
                          <tr key={product.product_id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3.5">
                              <div className="flex items-center gap-3">
                                {isSafeLogoDataUrl(product.image_data_url) ? (
                                  <img
                                    src={product.image_data_url}
                                    alt={product.name}
                                    className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 object-cover"
                                  />
                                ) : (
                                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                                    {product.is_loose_item ? (
                                      <Scale className="h-4 w-4 text-[#2563EB]" />
                                    ) : (
                                      <Package className="h-4 w-4" />
                                    )}
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <div className="font-semibold text-[#0F172A]">
                                    {product.name}
                                  </div>
                                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                                    <span className="font-mono text-[11px]">{product.sku}</span>
                                    {product.barcode && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="font-mono text-[11px]">
                                          {product.barcode}
                                        </span>
                                      </>
                                    )}
                                    <span aria-hidden="true">·</span>
                                    <span>{product.category}</span>
                                    {product.is_loose_item && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="font-medium text-[#2563EB]">Loose</span>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td className="px-3 py-3.5 text-right whitespace-nowrap">
                              <div className="font-mono text-sm font-bold text-[#0F172A] tabular-nums">
                                {formatINR(product.selling_price)}
                              </div>
                              <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                                {perms.canEditPurchasePrice
                                  ? `Cost ${formatINR(product.purchase_price)} · GST ${product.gst_rate}%`
                                  : `GST ${product.gst_rate}%`}
                              </div>
                            </td>

                            <td className="px-3 py-3.5 text-right whitespace-nowrap">
                              <div
                                className={`font-mono text-sm font-bold tabular-nums ${
                                  isOut
                                    ? 'text-red-600'
                                    : isLow
                                      ? 'text-[#F59E0B]'
                                      : 'text-[#10B981]'
                                }`}
                              >
                                {sellableQty} {product.unit}
                              </div>
                              {isOut && (
                                <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-600">
                                  <AlertTriangle className="h-3 w-3" />
                                  {isHi ? 'स्टॉक खत्म' : 'Out of Stock'}
                                </div>
                              )}
                              {isLow && !isOut && (
                                <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#F59E0B]">
                                  <AlertTriangle className="h-3 w-3" />
                                  {isHi ? 'कम स्टॉक' : 'Low Stock'}
                                </div>
                              )}
                              {expiredQty > 0 && (
                                <div className="text-[11px] font-medium text-red-600">
                                  {expiredQty} expired (excluded)
                                </div>
                              )}
                            </td>

                            <td className="px-4 py-3.5 text-right whitespace-nowrap">
                              {confirmDeleteId === product.product_id ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteProduct(product)}
                                    className="rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                                  >
                                    {isHi ? 'हटाएं' : 'Delete'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                                  >
                                    {isHi ? 'नहीं' : 'Cancel'}
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={isOut}
                                    title={isHi ? 'POS कार्ट में जोड़ें' : 'Add to POS Cart'}
                                    onClick={() => handleQuickAddCart(product, sellableQty)}
                                    className="flex h-9 w-9 items-center justify-center rounded-lg text-[#2563EB] hover:bg-blue-50 disabled:opacity-35"
                                  >
                                    <ShoppingBag className="h-4 w-4" />
                                  </button>
                                  {perms.canEditPurchasePrice && (
                                    <button
                                      type="button"
                                      title={isHi ? 'एडिट करें' : 'Edit product'}
                                      onClick={() => {
                                        setEditingProduct(product);
                                        setQuickAddOpen(true);
                                      }}
                                      className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-[#0F172A]"
                                    >
                                      <Edit3 className="h-4 w-4" />
                                    </button>
                                  )}
                                  {perms.canAdjustOrDeleteStock && (
                                    <>
                                      <button
                                        type="button"
                                        title={isHi ? 'स्टॉक एडजस्ट करें' : 'Adjust stock'}
                                        onClick={() => {
                                          setAdjustProductId(product.product_id);
                                          setAdjustOpen(true);
                                        }}
                                        className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-amber-50 hover:text-[#F59E0B]"
                                      >
                                        <SlidersHorizontal className="h-4 w-4" />
                                      </button>
                                      <button
                                        type="button"
                                        title={isHi ? 'प्रोडक्ट हटाएं' : 'Delete product'}
                                        onClick={() => setConfirmDeleteId(product.product_id)}
                                        className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600"
                                      >
                                        <Trash2 className="h-4 w-4" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              )}
                            </td>
                          </tr>
                        ),
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </>
      )}

      {/* SUB-TAB 2: Loose Items Quick Tap Grid & Price-to-Weight Calculator */}
      {subTab === 'loose' && (
        <LooseItemsPanel
          products={data.products}
          batchesByProduct={batchesByProduct}
          language={language}
          onAddToCart={onAddToCart}
          onQuickAdd={() => {
            setEditingProduct(null);
            setQuickAddOpen(true);
          }}
        />
      )}

      {/* SUB-TAB 3: Stock Movements & Customer Returns Ledger */}
      {subTab === 'ledger' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Stock Movements */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="font-display text-base font-bold text-[#0F172A]">
              {isHi ? 'स्टॉक मूवमेंट्स (stock_movements)' : 'Stock Movements Ledger'}
            </h3>
            {data.movements.length === 0 ? (
              <p className="mt-4 text-xs text-slate-500">
                {isHi ? 'अभी कोई स्टॉक मूवमेंट नहीं है।' : 'No stock movements recorded yet.'}
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100">
                {data.movements.map((mv) => (
                  <li key={mv.movement_id} className="flex items-start justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0F172A]">{mv.product_name}</div>
                      <div className="mt-0.5 text-xs text-slate-600">{mv.reason ?? mv.type}</div>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
                        {mv.type.toUpperCase()} · {new Date(mv.created_at).toLocaleString()}
                      </div>
                    </div>
                    <div
                      className={`font-mono text-sm font-bold tabular-nums whitespace-nowrap ${
                        mv.qty_delta >= 0 ? 'text-[#10B981]' : 'text-red-600'
                      }`}
                    >
                      {mv.qty_delta > 0 ? `+${mv.qty_delta}` : mv.qty_delta}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Customer Returns */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="font-display text-base font-bold text-[#0F172A]">
              {isHi ? 'ग्राहक वापसी (Customer Returns)' : 'Customer Returns Log'}
            </h3>
            {data.returns.length === 0 ? (
              <p className="mt-4 text-xs text-slate-500">
                {isHi
                  ? 'अभी कोई ग्राहक रिटर्न लॉग नहीं हुआ है।'
                  : 'No customer returns logged yet. Use "Customer Return" above to record sellable vs. damaged returns.'}
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100">
                {data.returns.map((ret) => (
                  <li key={ret.return_id} className="flex items-start justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0F172A]">{ret.product_name}</div>
                      <div className="mt-0.5 text-xs text-slate-600">{ret.reason}</div>
                      <div className="mt-0.5 text-xs font-medium">
                        <span
                          className={
                            ret.restocked ? 'text-[#10B981]' : 'text-red-600'
                          }
                        >
                          {ret.condition.toUpperCase()} ·{' '}
                          {ret.restocked ? 'Restocked into Sellable' : 'Not Restocked'}
                        </span>
                      </div>
                    </div>
                    <div className="text-right font-mono text-xs tabular-nums whitespace-nowrap">
                      <div className="font-bold text-[#0F172A]">Qty {ret.qty}</div>
                      <div className="text-slate-500">Refund {formatINR(ret.refund_amount)}</div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* Stage 3 Modals */}
      <QuickAddProductModal
        open={quickAddOpen}
        onClose={() => {
          setQuickAddOpen(false);
          setEditingProduct(null);
        }}
        editingProduct={editingProduct}
        language={language}
        actorName={actorName}
        activeBusinessId={activeBusinessId}
        activeRole={activeRole}
      />

      <StockAdjustmentModal
        open={adjustOpen}
        onClose={() => setAdjustOpen(false)}
        products={data.products}
        initialProductId={adjustProductId}
        language={language}
        actorName={actorName}
      />

      <CustomerReturnModal
        open={returnOpen}
        onClose={() => setReturnOpen(false)}
        products={data.products}
        initialProductId={returnProductId}
        language={language}
        actorName={actorName}
      />
    </div>
  );
};
