import React, {useMemo, useState} from 'react';
import {
  AlertCircle,
  CheckCircle2,
  PackagePlus,
  Scale,
  ShoppingBag,
} from 'lucide-react';
import type {ProductBatchRecord, ProductRecord} from '../../db/offlineDb';
import {formatINR, type Language} from '../../i18n';
import {computeSellableStock} from '../../lib/inventoryEngine';
import type {PosCartItem} from '../../types/cart';

interface LooseItemsPanelProps {
  products: ProductRecord[];
  batchesByProduct: Map<string, ProductBatchRecord[]>;
  language: Language;
  onAddToCart: (item: PosCartItem) => void;
  onQuickAdd: () => void;
}

const PRESET_RUPEES = [20, 50, 100, 200, 500];

export const LooseItemsPanel: React.FC<LooseItemsPanelProps> = ({
  products,
  batchesByProduct,
  language,
  onAddToCart,
  onQuickAdd,
}) => {
  const isHi = language === 'hi';
  const looseItems = useMemo(() => products.filter((p) => p.is_loose_item), [products]);

  const [selectedId, setSelectedId] = useState<string>(looseItems[0]?.product_id ?? '');
  const [calcMode, setCalcMode] = useState<'price' | 'weight'>('price');
  const [rupeeInput, setRupeeInput] = useState('50');
  const [gramsInput, setGramsInput] = useState('500');
  const [addedToast, setAddedToast] = useState<string | null>(null);

  const selectedProduct =
    looseItems.find((p) => p.product_id === selectedId) ?? looseItems[0] ?? null;

  if (looseItems.length === 0) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-[#2563EB]">
          <Scale className="h-6 w-6" />
        </div>
        <h3 className="mt-4 font-display text-base font-bold text-[#0F172A]">
          {isHi ? 'अभी कोई खुला आइटम (Loose Item) नहीं है' : 'No Loose Items Added Yet'}
        </h3>
        <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
          {isHi
            ? 'चीनी, चावल, दाल या खुले तेल को Quick Add में "Is Loose Item" चालू करके जोड़ें।'
            : 'Add Sugar, Rice, Dal, or Loose Oil via Quick Add → More Details → "Is Loose Item", or load sample Kirana data.'}
        </p>
        <button
          type="button"
          onClick={onQuickAdd}
          className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1D4ED8]"
        >
          <PackagePlus className="h-4 w-4" />
          {isHi ? 'नया खुला आइटम जोड़ें' : 'Quick Add Loose Item'}
        </button>
      </section>
    );
  }

  const unitLabel = selectedProduct?.unit || 'KG';
  const isLiquid = unitLabel.toLowerCase().startsWith('l');
  const smallUnitLabel = isLiquid ? 'ml' : 'g';
  const sellable = selectedProduct
    ? computeSellableStock(
        selectedProduct,
        batchesByProduct.get(selectedProduct.product_id) ?? [],
      ).sellableQty
    : 0;

  const perUnitPrice = selectedProduct?.selling_price ?? 0;

  // Compute exact weight and payable price
  let calculatedKg = 0;
  let calculatedGrams = 0;
  let calculatedPrice = 0;

  if (perUnitPrice > 0) {
    if (calcMode === 'price') {
      const amt = Math.max(0, Number(rupeeInput) || 0);
      calculatedPrice = Number(amt.toFixed(2));
      calculatedKg = Number((amt / perUnitPrice).toFixed(3));
      calculatedGrams = Math.round((amt / perUnitPrice) * 1000);
    } else {
      const g = Math.max(0, Number(gramsInput) || 0);
      calculatedGrams = Math.round(g);
      calculatedKg = Number((g / 1000).toFixed(3));
      calculatedPrice = Number((calculatedKg * perUnitPrice).toFixed(2));
    }
  }

  const exceedsStock = calculatedKg > sellable + 0.0001;

  const formatWeightDisplay = (grams: number, kg: number): string => {
    if (grams < 1000) return `${grams} ${smallUnitLabel}`;
    return `${kg.toFixed(3)} ${unitLabel} (${grams.toLocaleString('en-IN')} ${smallUnitLabel})`;
  };

  const handleAddLooseToCart = () => {
    if (!selectedProduct || calculatedKg <= 0 || exceedsStock) return;
    const displayWeight = formatWeightDisplay(calculatedGrams, calculatedKg);
    onAddToCart({
      cart_key: `${selectedProduct.product_id}-loose-${calculatedGrams}`,
      product_id: selectedProduct.product_id,
      name: selectedProduct.name,
      unit: selectedProduct.unit,
      qty: calculatedKg,
      unit_price: selectedProduct.selling_price,
      gst_rate: selectedProduct.gst_rate,
      is_loose_item: true,
      display_weight: displayWeight,
    });
    setAddedToast(
      isHi
        ? `${selectedProduct.name} (${displayWeight} · ₹${calculatedPrice}) कार्ट में जुड़ गया`
        : `Added ${selectedProduct.name} (${displayWeight} · ₹${calculatedPrice}) to POS Cart`,
    );
    setTimeout(() => setAddedToast(null), 3000);
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: Visual Quick Tap Grid */}
      <div className="lg:col-span-7">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-bold text-[#0F172A]">
              {isHi ? 'खुले आइटम — क्विक टैप ग्रिड' : 'Loose Items Quick Tap Grid'}
            </h3>
            <p className="text-xs text-slate-500">
              {isHi
                ? 'किसी भी आइटम पर टैप करें और ₹ डालकर तुरंत सटीक वज़न निकालें।'
                : 'Tap an item, enter ₹ amount, and add exact calculated weight to POS cart.'}
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            {looseItems.length} items
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {looseItems.map((item) => {
            const itemSellable = computeSellableStock(
              item,
              batchesByProduct.get(item.product_id) ?? [],
            ).sellableQty;
            const active = selectedProduct?.product_id === item.product_id;
            const low = itemSellable > 0 && itemSellable <= item.min_stock_alert;
            const out = itemSellable <= 0;

            return (
              <button
                key={item.product_id}
                type="button"
                onClick={() => setSelectedId(item.product_id)}
                className={`flex min-h-[112px] flex-col justify-between rounded-2xl border p-4 text-left transition-colors ${
                  active
                    ? 'border-[#2563EB] bg-blue-50/70'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div>
                  <div className="line-clamp-2 font-display text-sm font-bold text-[#0F172A]">
                    {isHi && item.name_hi ? item.name_hi : item.name}
                  </div>
                  <div className="mt-1 font-mono text-base font-bold text-[#2563EB] tabular-nums">
                    {formatINR(item.selling_price)}/{item.unit}
                  </div>
                </div>

                <div
                  className={`mt-2 font-mono text-xs font-medium tabular-nums ${
                    out ? 'text-red-600' : low ? 'text-[#F59E0B]' : 'text-slate-500'
                  }`}
                >
                  {out
                    ? isHi
                      ? 'स्टॉक खत्म'
                      : 'Out of Stock'
                    : `${itemSellable} ${item.unit} left`}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: Built-in Price-to-Weight Calculator */}
      {selectedProduct && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-5">
          <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3.5">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#2563EB]">
                <Scale className="h-4 w-4" />
                <span>{isHi ? '₹ से वज़न कैलकुलेटर' : 'Price-to-Weight Calculator'}</span>
              </div>
              <h4 className="mt-1 font-display text-lg font-bold text-[#0F172A]">
                {isHi && selectedProduct.name_hi ? selectedProduct.name_hi : selectedProduct.name}
              </h4>
              <div className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
                Rate: {formatINR(selectedProduct.selling_price)} / {unitLabel} · Stock: {sellable}{' '}
                {unitLabel}
              </div>
            </div>
          </div>

          {/* Mode Switch: By ₹ Price vs By Weight */}
          <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setCalcMode('price')}
              className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                calcMode === 'price'
                  ? 'bg-white text-[#0F172A] shadow-xs'
                  : 'text-slate-600 hover:text-[#0F172A]'
              }`}
            >
              {isHi ? '₹ राशि डालें' : 'Enter ₹ Amount'}
            </button>
            <button
              type="button"
              onClick={() => setCalcMode('weight')}
              className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                calcMode === 'weight'
                  ? 'bg-white text-[#0F172A] shadow-xs'
                  : 'text-slate-600 hover:text-[#0F172A]'
              }`}
            >
              {isHi ? `वज़न डालें (${smallUnitLabel})` : `Enter Weight (${smallUnitLabel})`}
            </button>
          </div>

          {calcMode === 'price' ? (
            <div className="mt-4">
              <label className="block text-xs font-semibold text-slate-700">
                {isHi ? 'ग्राहक ने कितने ₹ का मांगा?' : 'Customer Requested Amount (₹)'}
              </label>
              <input
                type="number"
                min="1"
                step="1"
                value={rupeeInput}
                onChange={(e) => setRupeeInput(e.target.value)}
                className="mt-1 min-h-[48px] w-full rounded-xl border border-slate-200 px-4 py-2 font-mono text-xl font-bold text-[#0F172A] tabular-nums focus:border-[#2563EB] focus:outline-none"
              />
              <div className="mt-2.5 flex flex-wrap gap-2">
                {PRESET_RUPEES.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setRupeeInput(String(amt))}
                    className={`min-h-[36px] rounded-lg border px-3 py-1 font-mono text-xs font-semibold tabular-nums transition-colors ${
                      rupeeInput === String(amt)
                        ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    ₹{amt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mt-4">
              <label className="block text-xs font-semibold text-slate-700">
                {isHi ? `वज़न (${smallUnitLabel})` : `Weight in ${smallUnitLabel}`}
              </label>
              <input
                type="number"
                min="10"
                step="10"
                value={gramsInput}
                onChange={(e) => setGramsInput(e.target.value)}
                className="mt-1 min-h-[48px] w-full rounded-xl border border-slate-200 px-4 py-2 font-mono text-xl font-bold text-[#0F172A] tabular-nums focus:border-[#2563EB] focus:outline-none"
              />
              <div className="mt-2.5 flex flex-wrap gap-2">
                {[100, 250, 500, 1000, 2000].map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGramsInput(String(g))}
                    className={`min-h-[36px] rounded-lg border px-3 py-1 font-mono text-xs font-semibold tabular-nums transition-colors ${
                      gramsInput === String(g)
                        ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {g >= 1000 ? `${g / 1000}${unitLabel}` : `${g}${smallUnitLabel}`}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Live Calculated Output */}
          <div className="mt-5 rounded-xl bg-slate-50 p-4">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">
                {isHi ? 'तौलने का सटीक वज़न' : 'Exact Weight to Weigh'}
              </span>
              <span className="font-mono text-2xl font-bold text-[#0F172A] tabular-nums">
                {calculatedGrams.toLocaleString('en-IN')} {smallUnitLabel}
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between text-xs text-slate-600">
              <span className="font-mono tabular-nums">
                = {calculatedKg.toFixed(3)} {unitLabel}
              </span>
              <span className="font-mono font-bold text-[#10B981] tabular-nums">
                ₹{calculatedPrice.toFixed(2)}
              </span>
            </div>
          </div>

          {exceedsStock && (
            <div className="mt-3 flex items-start gap-2 rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {isHi
                  ? `पर्याप्त स्टॉक नहीं है (उपलब्ध: ${sellable} ${unitLabel})।`
                  : `Exceeds available sellable stock (${sellable} ${unitLabel}).`}
              </span>
            </div>
          )}

          {addedToast && (
            <div
              role="status"
              className="mt-3 flex items-start gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
              <span>{addedToast}</span>
            </div>
          )}

          <button
            type="button"
            disabled={calculatedKg <= 0 || exceedsStock}
            onClick={handleAddLooseToCart}
            className="mt-4 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-45"
          >
            <ShoppingBag className="h-4 w-4" />
            <span>
              {isHi
                ? `POS कार्ट में जोड़ें (₹${calculatedPrice.toFixed(0)})`
                : `Add ${calculatedGrams}${smallUnitLabel} to POS Cart (₹${calculatedPrice.toFixed(2)})`}
            </span>
          </button>
        </section>
      )}
    </div>
  );
};
