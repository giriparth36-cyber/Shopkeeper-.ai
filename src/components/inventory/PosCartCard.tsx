import React, {useState} from 'react';
import {AlertCircle, CheckCircle2, Minus, Play, Plus, ShoppingBag, Trash2} from 'lucide-react';
import {formatINR, type Language} from '../../i18n';
import {deductStockFEFO, type FefoDeductionResult} from '../../lib/inventoryEngine';
import type {PosCartItem} from '../../types/cart';

interface PosCartCardProps {
  items: PosCartItem[];
  language: Language;
  actorName: string;
  onUpdateQty: (cartKey: string, delta: number) => void;
  onRemoveItem: (cartKey: string) => void;
  onClearCart: () => void;
}

interface CompletedSummary {
  itemCount: number;
  revenue: number;
  totalCogs: number;
  allocations: Array<{productName: string; result: FefoDeductionResult}>;
}

export const PosCartCard: React.FC<PosCartCardProps> = ({
  items,
  language,
  actorName,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
}) => {
  const isHi = language === 'hi';
  const [deducting, setDeducting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [completed, setCompleted] = useState<CompletedSummary | null>(null);

  if (items.length === 0 && !completed) return null;

  const subtotal = items.reduce((sum, item) => sum + item.qty * item.unit_price, 0);

  const handleFefoCheckout = async () => {
    if (items.length === 0) return;
    setDeducting(true);
    setError(null);
    setCompleted(null);

    const completedAllocations: Array<{productName: string; result: FefoDeductionResult}> = [];
    let totalCogs = 0;
    let totalRevenue = 0;
    const failedKeys = new Set<string>();
    const errorMessages: string[] = [];

    for (const item of items) {
      try {
        const res = await deductStockFEFO(item.product_id, item.qty, {
          actorName,
          reason: item.is_loose_item
            ? `POS Counter Loose Item (${item.display_weight ?? `${item.qty} ${item.unit}`})`
            : 'POS Counter FEFO Stock Deduction',
        });
        completedAllocations.push({productName: item.name, result: res});
        totalCogs += res.total_cogs;
        totalRevenue += item.qty * item.unit_price;
      } catch (err) {
        failedKeys.add(item.cart_key);
        errorMessages.push(
          `${item.name}: ${err instanceof Error ? err.message : 'Stock deduction failed'}`,
        );
      }
    }

    if (completedAllocations.length > 0) {
      setCompleted({
        itemCount: completedAllocations.length,
        revenue: totalRevenue,
        totalCogs: Math.round(totalCogs * 100) / 100,
        allocations: completedAllocations,
      });

      if (failedKeys.size === 0) {
        onClearCart();
      } else {
        for (const item of items) {
          if (!failedKeys.has(item.cart_key)) {
            onRemoveItem(item.cart_key);
          }
        }
      }
    }

    if (errorMessages.length > 0) {
      setError(errorMessages.join(' · '));
    }

    setDeducting(false);
  };

  return (
    <section className="rounded-2xl border border-blue-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB]">
            <ShoppingBag className="h-4 w-4" />
          </div>
          <div>
            <h3 className="font-display text-base font-bold text-[#0F172A]">
              {isHi ? 'काउंटर POS कार्ट (स्कैनर और खुले आइटम)' : 'Counter POS Cart (Scanner & Loose Items)'}
            </h3>
            <p className="text-xs text-slate-500">
              {isHi
                ? 'बारकोड स्कैनर, स्टॉक या खुले आइटम कैलकुलेटर से जोड़े गए आइटम'
                : 'Items queued from Barcode Scanner, Loose Items calculator, or Stock catalog'}
            </p>
          </div>
        </div>

        {items.length > 0 && (
          <button
            type="button"
            onClick={onClearCart}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {isHi ? 'कार्ट खाली करें' : 'Clear Cart'}
          </button>
        )}
      </div>

      {items.length > 0 && (
        <>
          <ul className="divide-y divide-slate-100">
            {items.map((item) => {
              const lineTotal = item.qty * item.unit_price;
              return (
                <li
                  key={item.cart_key}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-[#0F172A]">{item.name}</div>
                    <div className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
                      {item.is_loose_item && item.display_weight
                        ? `${item.display_weight} @ ${formatINR(item.unit_price)}/${item.unit}`
                        : `${item.qty} ${item.unit} × ${formatINR(item.unit_price)}`}
                      {item.gst_rate > 0 ? ` · GST ${item.gst_rate}%` : ''}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {!item.is_loose_item && (
                      <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50">
                        <button
                          type="button"
                          aria-label="Decrease quantity"
                          onClick={() => onUpdateQty(item.cart_key, -1)}
                          className="flex h-8 w-8 items-center justify-center text-slate-600 hover:text-[#0F172A]"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="min-w-[28px] text-center font-mono text-xs font-bold text-[#0F172A] tabular-nums">
                          {item.qty}
                        </span>
                        <button
                          type="button"
                          aria-label="Increase quantity"
                          onClick={() => onUpdateQty(item.cart_key, 1)}
                          className="flex h-8 w-8 items-center justify-center text-slate-600 hover:text-[#0F172A]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}

                    <div className="min-w-[78px] text-right font-mono text-sm font-bold text-[#0F172A] tabular-nums">
                      {formatINR(lineTotal)}
                    </div>

                    <button
                      type="button"
                      aria-label={`Remove ${item.name}`}
                      onClick={() => onRemoveItem(item.cart_key)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5">
            <div>
              <div className="text-xs text-slate-500">
                {isHi ? 'कार्ट कुल राशि' : 'Cart Subtotal'} ({items.length}{' '}
                {items.length === 1 ? 'item' : 'items'})
              </div>
              <div className="font-mono text-xl font-bold text-[#0F172A] tabular-nums">
                {formatINR(subtotal)}
              </div>
            </div>

            <button
              type="button"
              disabled={deducting}
              onClick={() => void handleFefoCheckout()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50"
            >
              <Play className="h-4 w-4" />
              {deducting
                ? isHi
                  ? 'FEFO स्टॉक कट रहा है…'
                  : 'Deducting via FEFO…'
                : isHi
                  ? 'FEFO से स्टॉक काटें और COGS देखें'
                  : 'Deduct Stock (FEFO) & Log COGS'}
            </button>
          </div>
        </>
      )}

      {error && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {completed && (
        <div
          role="status"
          className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-950"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-bold">
              <CheckCircle2 className="h-4 w-4 text-[#10B981]" />
              <span>
                {isHi
                  ? `${completed.itemCount} आइटम FEFO से काटे गए`
                  : `Deducted ${completed.itemCount} item(s) via FEFO`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setCompleted(null)}
              className="text-xs font-semibold text-emerald-800 hover:underline"
            >
              {isHi ? 'बंद करें' : 'Dismiss'}
            </button>
          </div>
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] tabular-nums">
            <span>Revenue: {formatINR(completed.revenue)}</span>
            <span>Actual Batch COGS: ₹{completed.totalCogs.toFixed(2)}</span>
            <span className="font-bold text-[#10B981]">
              Est. Gross Profit: {formatINR(completed.revenue - completed.totalCogs)}
            </span>
          </div>
        </div>
      )}
    </section>
  );
};
