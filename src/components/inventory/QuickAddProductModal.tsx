import React, {useEffect, useRef, useState} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {
  AlertCircle,
  Barcode,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  PackagePlus,
  Scale,
  Trash2,
  X,
} from 'lucide-react';
import {
  createClientTxId,
  enqueueSyncMutation,
  offlineDb,
  recordAuditLog,
  type ProductRecord,
  type TeamRole,
} from '../../db/offlineDb';
import type {Language} from '../../i18n';
import {isSafeLogoDataUrl, processLogoImageFile} from '../../lib/categoryDefaults';
import {getRolePermissions} from '../../lib/rbac';

const PRODUCT_UNITS = ['Piece', 'KG', 'Gram', 'Litre', 'Box', 'Packet'] as const;
const GST_RATES = [0, 5, 12, 18, 28] as const;

interface QuickAddProductModalProps {
  open: boolean;
  onClose: () => void;
  editingProduct?: ProductRecord | null;
  prefilledBarcode?: string;
  language: Language;
  actorName: string;
  activeBusinessId: string;
  activeRole?: TeamRole;
  onSaved?: (product: ProductRecord) => void;
}

function generateAutoSku(name: string): string {
  const slug = name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 8);
  const rand = Math.floor(100 + Math.random() * 900);
  return `${slug || 'ITEM'}-${rand}`;
}

export const QuickAddProductModal: React.FC<QuickAddProductModalProps> = ({
  open,
  onClose,
  editingProduct = null,
  prefilledBarcode = '',
  language,
  actorName,
  activeBusinessId,
  activeRole = 'owner',
  onSaved,
}) => {
  const isHi = language === 'hi';
  const canEditPurchasePrice = getRolePermissions(activeRole).canEditPurchasePrice;
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  // 4 Mandatory Zero-Overwhelm Fields
  const [name, setName] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [currentStock, setCurrentStock] = useState('');

  // Expandable "More Details" Accordion (Collapsed by default for Quick Add!)
  const [showMore, setShowMore] = useState(false);
  const [barcode, setBarcode] = useState('');
  const [sku, setSku] = useState('');
  const [mrp, setMrp] = useState('');
  const [wholesalePrice, setWholesalePrice] = useState('');
  const [gstRate, setGstRate] = useState<number>(0);
  const [brand, setBrand] = useState('');
  const [category, setCategory] = useState('General');
  const [unit, setUnit] = useState<string>('Piece');
  const [supplierId, setSupplierId] = useState('');
  const [mfgDate, setMfgDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [minStockAlert, setMinStockAlert] = useState('5');
  const [imageDataUrl, setImageDataUrl] = useState<string | undefined>(undefined);
  const [description, setDescription] = useState('');
  const [isLooseItem, setIsLooseItem] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const suppliers = useLiveQuery(() => offlineDb.suppliers.toArray(), []);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingProduct) {
      setName(editingProduct.name);
      setPurchasePrice(String(editingProduct.purchase_price));
      setSellingPrice(String(editingProduct.selling_price));
      setCurrentStock(String(editingProduct.stock_qty));
      setBarcode(editingProduct.barcode ?? '');
      setSku(editingProduct.sku);
      setMrp(editingProduct.mrp ? String(editingProduct.mrp) : '');
      setWholesalePrice(
        editingProduct.wholesale_price !== undefined ? String(editingProduct.wholesale_price) : '',
      );
      setGstRate(editingProduct.gst_rate ?? 0);
      setBrand(editingProduct.brand ?? '');
      setCategory(editingProduct.category || 'General');
      setUnit(editingProduct.unit || 'Piece');
      setSupplierId(editingProduct.supplier_id ?? '');
      setMfgDate(editingProduct.mfg_date ?? '');
      setExpiryDate(editingProduct.expiry_date ?? '');
      setMinStockAlert(String(editingProduct.min_stock_alert ?? 5));
      setImageDataUrl(editingProduct.image_data_url);
      setDescription(editingProduct.description ?? '');
      setIsLooseItem(Boolean(editingProduct.is_loose_item));
      setShowMore(false);
    } else {
      setName('');
      setPurchasePrice('');
      setSellingPrice('');
      setCurrentStock('');
      setBarcode(prefilledBarcode);
      setSku('');
      setMrp('');
      setWholesalePrice('');
      setGstRate(0);
      setBrand('');
      setCategory('General');
      setUnit('Piece');
      setSupplierId('');
      setMfgDate('');
      setExpiryDate('');
      setMinStockAlert('5');
      setImageDataUrl(undefined);
      setDescription('');
      setIsLooseItem(false);
      setShowMore(false);
    }
  }, [open, editingProduct, prefilledBarcode]);

  if (!open) return null;

  const numPurchase = Number(purchasePrice);
  const numSelling = Number(sellingPrice);
  const marginPerUnit =
    Number.isFinite(numPurchase) && Number.isFinite(numSelling) && sellingPrice !== ''
      ? numSelling - numPurchase
      : null;

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const safeDataUrl = await processLogoImageFile(file);
      setImageDataUrl(safeDataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      if (imageInputRef.current) {
        imageInputRef.current.value = '';
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!canEditPurchasePrice) {
      setError(
        isHi
          ? 'स्टाफ खरीद मूल्य या प्रोडक्ट विवरण नहीं बदल सकते। Manager/Owner अनुमति आवश्यक है।'
          : 'Staff accounts cannot add products or modify Purchase Prices. Manager/Owner role required.',
      );
      return;
    }

    const trimmedName = name.trim();
    const pPrice = Number(purchasePrice);
    const sPrice = Number(sellingPrice);
    const stockVal = Number(currentStock);

    if (!trimmedName) {
      setError(isHi ? 'प्रोडक्ट का नाम ज़रूरी है।' : 'Product Name is required.');
      return;
    }
    if (!Number.isFinite(pPrice) || pPrice < 0) {
      setError(isHi ? 'सही खरीद मूल्य (Purchase Price) डालें।' : 'Enter a valid Purchase Price (₹0 or more).');
      return;
    }
    if (!Number.isFinite(sPrice) || sPrice < 0) {
      setError(isHi ? 'सही बिक्री मूल्य (Selling Price) डालें।' : 'Enter a valid Selling Price (₹0 or more).');
      return;
    }
    if (!Number.isFinite(stockVal) || stockVal < 0) {
      setError(isHi ? 'सही स्टॉक मात्रा डालें।' : 'Current Stock cannot be negative.');
      return;
    }

    const mrpVal = mrp.trim() ? Number(mrp) : sPrice;
    const wholesaleVal = wholesalePrice.trim() ? Number(wholesalePrice) : undefined;
    const minAlertVal = minStockAlert.trim() ? Math.max(0, Number(minStockAlert)) : 5;

    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const productId = editingProduct?.product_id ?? createClientTxId();
      const finalSku = sku.trim().toUpperCase() || editingProduct?.sku || generateAutoSku(trimmedName);

      const record: ProductRecord = {
        product_id: productId,
        business_id: editingProduct?.business_id ?? activeBusinessId,
        sku: finalSku,
        barcode: barcode.trim() || undefined,
        name: trimmedName,
        brand: brand.trim() || undefined,
        category: category.trim() || 'General',
        unit: isLooseItem && unit === 'Piece' ? 'KG' : unit,
        purchase_price: pPrice,
        selling_price: sPrice,
        wholesale_price: Number.isFinite(wholesaleVal) ? wholesaleVal : undefined,
        mrp: Number.isFinite(mrpVal) && mrpVal >= 0 ? mrpVal : sPrice,
        gst_rate: gstRate,
        supplier_id: supplierId || undefined,
        mfg_date: mfgDate || undefined,
        expiry_date: expiryDate || undefined,
        image_data_url: imageDataUrl,
        description: description.trim() || undefined,
        is_loose_item: isLooseItem,
        stock_qty: stockVal,
        min_stock_alert: Number.isFinite(minAlertVal) ? minAlertVal : 5,
        updated_at: nowIso,
        is_demo: editingProduct?.is_demo ?? false,
      };

      if (editingProduct?.id !== undefined) {
        await offlineDb.products.update(editingProduct.id, record);
        await enqueueSyncMutation({
          entity_type: 'products',
          action: 'update',
          payload: record as unknown as Record<string, unknown>,
          is_demo: record.is_demo,
        });
        await recordAuditLog({
          actor_name: actorName,
          actor_role: 'owner',
          action: 'UPDATE_PRODUCT',
          entity_type: 'products',
          entity_id: productId,
          summary: `Updated product ${trimmedName} (₹${sPrice}, stock ${stockVal} ${record.unit})`,
          is_demo: record.is_demo,
        });
      } else {
        const addedId = await offlineDb.products.add(record);
        record.id = addedId;

        // If an expiry date and initial stock were entered on Quick Add, create an initial batch automatically
        if (expiryDate && stockVal > 0) {
          await offlineDb.product_batches.add({
            batch_id: createClientTxId(),
            product_id: productId,
            product_name: trimmedName,
            batch_number: `INIT-${finalSku.slice(0, 6)}`,
            mfg_date: mfgDate || undefined,
            expiry_date: expiryDate,
            initial_qty: stockVal,
            qty_available: stockVal,
            purchase_price: pPrice,
            mrp: record.mrp,
            created_at: nowIso,
            is_demo: false,
          });
        }

        await enqueueSyncMutation({
          entity_type: 'products',
          action: 'create',
          payload: record as unknown as Record<string, unknown>,
          is_demo: false,
        });
        await recordAuditLog({
          actor_name: actorName,
          actor_role: 'owner',
          action: 'CREATE_PRODUCT',
          entity_type: 'products',
          entity_id: productId,
          summary: `Added product ${trimmedName} (stock ${stockVal} ${record.unit}, sell ₹${sPrice})`,
          is_demo: false,
        });
      }

      onSaved?.(record);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save product.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/50 p-3 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-add-product-title"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB]">
              <PackagePlus className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="quick-add-product-title"
                className="font-display text-base font-bold text-[#0F172A]"
              >
                {editingProduct
                  ? isHi
                    ? 'प्रोडक्ट एडिट करें'
                    : 'Edit Product'
                  : isHi
                    ? 'तेज़ी से नया प्रोडक्ट जोड़ें'
                    : 'Quick Add Product'}
              </h2>
              <p className="text-xs text-slate-500">
                {isHi
                  ? 'सिर्फ 4 ज़रूरी फील्ड भरें — बाकी जानकारी "More Details" में वैकल्पिक है।'
                  : 'Fill just 4 essential fields. Everything else is optional under More Details.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-[#0F172A]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
            {/* Scanned Barcode Context Strip */}
            {!editingProduct && barcode && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs">
                <div className="flex items-center gap-2 font-medium text-[#1D4ED8]">
                  <Barcode className="h-4 w-4 shrink-0" />
                  <span>{isHi ? 'स्कैन किया गया बारकोड:' : 'Pre-filled Barcode:'}</span>
                  <span className="font-mono font-bold">{barcode}</span>
                </div>
              </div>
            )}

            {/* 4 Mandatory Zero-Overwhelm Fields */}
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {isHi ? '1. प्रोडक्ट का नाम *' : '1. Product Name *'}
              </label>
              <input
                type="text"
                required
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={isHi ? 'जैसे: Parle-G Biscuit 80g' : 'e.g. Parle-G Biscuit 80g'}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {isHi ? '2. खरीद रेट (₹) *' : '2. Purchase Price (₹) *'}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  disabled={!canEditPurchasePrice}
                  value={purchasePrice}
                  onChange={(e) => setPurchasePrice(e.target.value)}
                  placeholder="0"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 font-mono text-sm text-[#0F172A] tabular-nums focus:border-[#2563EB] focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {isHi ? '3. बिक्री रेट (₹) *' : '3. Selling Price (₹) *'}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={sellingPrice}
                  onChange={(e) => setSellingPrice(e.target.value)}
                  placeholder="0"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 font-mono text-sm text-[#0F172A] tabular-nums focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {isHi ? '4. मौजूदा स्टॉक *' : '4. Current Stock *'}
                </label>
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  required
                  value={currentStock}
                  onChange={(e) => setCurrentStock(e.target.value)}
                  placeholder="0"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 font-mono text-sm text-[#0F172A] tabular-nums focus:border-[#2563EB] focus:outline-none"
                />
              </div>
            </div>

            {marginPerUnit !== null && (
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>{isHi ? 'प्रति यूनिट अनुमानित मुनाफा' : 'Estimated Margin / Unit'}</span>
                <span
                  className={`font-mono font-semibold tabular-nums ${
                    marginPerUnit >= 0 ? 'text-[#10B981]' : 'text-red-600'
                  }`}
                >
                  {marginPerUnit >= 0 ? '+' : ''}₹{marginPerUnit.toFixed(2)}
                </span>
              </div>
            )}

            {/* Expandable "More Details" Accordion */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70">
              <button
                type="button"
                onClick={() => setShowMore((prev) => !prev)}
                aria-expanded={showMore}
                className="flex min-h-[44px] w-full items-center justify-between px-4 py-2.5 text-left text-sm font-semibold text-[#0F172A] hover:bg-slate-100/70"
              >
                <span>
                  {isHi
                    ? 'अधिक जानकारी (Barcode, GST, यूनिट, एक्सपायरी, खुला आइटम)'
                    : 'More Details (Barcode, SKU, GST, Unit, Expiry, Loose Item)'}
                </span>
                {showMore ? (
                  <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" />
                ) : (
                  <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
                )}
              </button>

              {showMore && (
                <div className="space-y-4 border-t border-slate-200 bg-white p-4">
                  {/* Is Loose Item Toggle */}
                  <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3.5 py-3">
                    <div className="flex items-center gap-2.5">
                      <Scale className="h-4 w-4 shrink-0 text-[#2563EB]" />
                      <div>
                        <div className="text-xs font-semibold text-[#0F172A]">
                          {isHi ? 'खुला आइटम (Is Loose Item)' : 'Is Loose Item (Non-Barcode)'}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {isHi
                            ? 'चीनी, चावल, दाल, तेल के लिए Quick Tap Grid और ₹→वज़न कैलकुलेटर में दिखेगा।'
                            : 'Shows in Quick Tap Grid with Price-to-Weight calculator (e.g. Sugar, Rice, Dal).'}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isLooseItem}
                      onClick={() => {
                        const next = !isLooseItem;
                        setIsLooseItem(next);
                        if (next && unit === 'Piece') setUnit('KG');
                      }}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                        isLooseItem ? 'bg-[#2563EB]' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                          isLooseItem ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Barcode & SKU */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium text-slate-700">Barcode</label>
                      <input
                        type="text"
                        value={barcode}
                        onChange={(e) => setBarcode(e.target.value)}
                        placeholder="8901725121105"
                        className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 px-3 py-1.5 font-mono text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700">SKU</label>
                      <input
                        type="text"
                        value={sku}
                        onChange={(e) => setSku(e.target.value.toUpperCase())}
                        placeholder="Auto-generated if empty"
                        className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 px-3 py-1.5 font-mono text-sm uppercase text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* MRP, Wholesale Price, GST % */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700">MRP (₹)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={mrp}
                        onChange={(e) => setMrp(e.target.value)}
                        placeholder={sellingPrice || '0'}
                        className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 px-3 py-1.5 font-mono text-sm tabular-nums focus:border-[#2563EB] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        Wholesale Price (₹)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={wholesalePrice}
                        onChange={(e) => setWholesalePrice(e.target.value)}
                        placeholder="Optional"
                        className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 px-3 py-1.5 font-mono text-sm tabular-nums focus:border-[#2563EB] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700">GST %</label>
                      <select
                        value={gstRate}
                        onChange={(e) => setGstRate(Number(e.target.value))}
                        className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono text-sm focus:border-[#2563EB] focus:outline-none"
                      >
                        {GST_RATES.map((r) => (
                          <option key={r} value={r}>
                            {r}% GST
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Brand, Category, Unit */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700">Brand</label>
                      <input
                        type="text"
                        value={brand}
                        onChange={(e) => setBrand(e.target.value)}
                        placeholder="e.g. Amul, Tata"
                        className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 px-3 py-1.5 text-sm focus:border-[#2563EB] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700">Category</label>
                      <input
                        type="text"
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        placeholder="Staples & Grains"
                        className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 px-3 py-1.5 text-sm focus:border-[#2563EB] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700">Unit</label>
                      <select
                        value={unit}
                        onChange={(e) => setUnit(e.target.value)}
                        className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm focus:border-[#2563EB] focus:outline-none"
                      >
                        {PRODUCT_UNITS.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                        {!PRODUCT_UNITS.includes(unit as (typeof PRODUCT_UNITS)[number]) && (
                          <option value={unit}>{unit}</option>
                        )}
                      </select>
                    </div>
                  </div>

                  {/* Supplier & Min Stock Alert */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium text-slate-700">Supplier</label>
                      <select
                        value={supplierId}
                        onChange={(e) => setSupplierId(e.target.value)}
                        className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm focus:border-[#2563EB] focus:outline-none"
                      >
                        <option value="">None / Select Supplier</option>
                        {(suppliers ?? []).map((sup) => (
                          <option key={sup.supplier_id} value={sup.supplier_id}>
                            {sup.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        Min Stock Alert
                      </label>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        value={minStockAlert}
                        onChange={(e) => setMinStockAlert(e.target.value)}
                        className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 px-3 py-1.5 font-mono text-sm tabular-nums focus:border-[#2563EB] focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Mfg Date & Expiry Date */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium text-slate-700">Mfg Date</label>
                      <input
                        type="date"
                        value={mfgDate}
                        onChange={(e) => setMfgDate(e.target.value)}
                        className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 px-3 py-1.5 font-mono text-sm focus:border-[#2563EB] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        Expiry Date
                      </label>
                      <input
                        type="date"
                        value={expiryDate}
                        onChange={(e) => setExpiryDate(e.target.value)}
                        className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 px-3 py-1.5 font-mono text-sm focus:border-[#2563EB] focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Product Image */}
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Product Image (PNG / JPG / WebP)
                    </label>
                    <div className="mt-1.5 flex items-center gap-3">
                      {isSafeLogoDataUrl(imageDataUrl) ? (
                        <img
                          src={imageDataUrl}
                          alt="Product preview"
                          className="h-12 w-12 shrink-0 rounded-xl border border-slate-200 object-cover"
                        />
                      ) : (
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-dashed border-slate-300 text-slate-400">
                          <ImagePlus className="h-5 w-5" />
                        </div>
                      )}
                      <input
                        ref={imageInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => void handleImageUpload(e)}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => imageInputRef.current?.click()}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-50"
                      >
                        <ImagePlus className="h-3.5 w-3.5 text-[#2563EB]" />
                        {isHi ? 'फोटो चुनें' : 'Upload Photo'}
                      </button>
                      {imageDataUrl && (
                        <button
                          type="button"
                          onClick={() => setImageDataUrl(undefined)}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          {isHi ? 'हटाएं' : 'Remove'}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Description */}
                  <div>
                    <label className="block text-xs font-medium text-slate-700">Description</label>
                    <textarea
                      rows={2}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Optional product notes or shelf location"
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span>{error}</span>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
            >
              {isHi ? 'रद्द करें' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#2563EB] px-5 py-2 text-sm font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
            >
              {saving
                ? isHi
                  ? 'सेव हो रहा है…'
                  : 'Saving…'
                : editingProduct
                  ? isHi
                    ? 'बदलाव सेव करें'
                    : 'Save Changes'
                  : isHi
                    ? 'प्रोडक्ट सेव करें'
                    : 'Add Product'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
