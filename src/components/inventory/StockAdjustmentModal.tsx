import React, {useEffect, useState} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {AlertCircle, SlidersHorizontal, X} from 'lucide-react';
import {offlineDb, type ProductRecord} from '../../db/offlineDb';
import type {Language} from '../../i18n';
import {recordStockAdjustment, type StockAdjustmentKind} from '../../lib/inventoryEngine';

interface StockAdjustmentModalProps {
  open: boolean;
  onClose: () => void;
  products: ProductRecord[];
  initialProductId?: string;
  language: Language;
  actorName: string;
}

const ADJUSTMENT_KINDS: Array<{id: StockAdjustmentKind; labelEn: string; labelHi: string}> = [
  {id: 'damaged', labelEn: 'Damaged', labelHi: 'खराब / टूटा'},
  {id: 'missing', labelEn: 'Missing', labelHi: 'कम / गुम'},
  {id: 'returned', labelEn: 'Returned (+)', labelHi: 'वापसी (+)'},
  {id: 'expired', labelEn: 'Expired', labelHi: 'एक्सपायर्ड'},
];

export const StockAdjustmentModal: React.FC<StockAdjustmentModalProps> = ({
  open,
  onClose,
  products,
  initialProductId,
  language,
  actorName,
}) => {
  const isHi = language === 'hi';
  const [productId, setProductId] = useState(initialProductId ?? '');
  const [batchId, setBatchId] = useState('');
  const [kind, setKind] = useState<StockAdjustmentKind>('damaged');
  const [qty, setQty] = useState('1');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setProductId(initialProductId || products[0]?.product_id || '');
    setBatchId('');
    setKind('damaged');
    setQty('1');
    setReason('');
  }, [open, initialProductId, products]);

  const productBatches = useLiveQuery(
    async () =>
      productId
        ? offlineDb.product_batches.where('product_id').equals(productId).toArray()
        : [],
    [productId],
  );

  if (!open) return null;

  const selectedProduct = products.find((p) => p.product_id === productId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!productId) {
      setError(isHi ? 'प्रोडक्ट चुनें।' : 'Please select a product.');
      return;
    }
    if (!reason.trim()) {
      setError(isHi ? 'स्टॉक एडजस्टमेंट का कारण लिखना ज़रूरी है।' : 'A reason is mandatory.');
      return;
    }

    setSaving(true);
    try {
      await recordStockAdjustment({
        productId,
        batchId: batchId || undefined,
        kind,
        qty: Number(qty),
        reason,
        actorName,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Stock adjustment failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="stock-adjust-title"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-[#F59E0B]">
              <SlidersHorizontal className="h-5 w-5" />
            </div>
            <div>
              <h2 id="stock-adjust-title" className="font-display text-base font-bold text-[#0F172A]">
                {isHi ? 'स्टॉक एडजस्टमेंट' : 'Stock Adjustment'}
              </h2>
              <p className="text-xs text-slate-500">
                {isHi
                  ? 'stock_movements और sync_queue में अपने-आप लॉग होता है।'
                  : 'Logs directly to stock_movements and sync_queue with audit trail.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-5">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              {isHi ? 'प्रोडक्ट चुनें' : 'Select Product'}
            </label>
            <select
              value={productId}
              onChange={(e) => {
                setProductId(e.target.value);
                setBatchId('');
              }}
              className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
            >
              {products.map((p) => (
                <option key={p.product_id} value={p.product_id}>
                  {p.name} ({p.stock_qty} {p.unit})
                </option>
              ))}
            </select>
          </div>

          {productBatches && productBatches.length > 0 && (
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {isHi ? 'बैच (वैकल्पिक)' : 'Target Batch (Optional)'}
              </label>
              <select
                value={batchId}
                onChange={(e) => setBatchId(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              >
                <option value="">Product-level adjustment</option>
                {productBatches.map((b) => (
                  <option key={b.batch_id} value={b.batch_id}>
                    {b.batch_number} · Exp {b.expiry_date} · Qty {b.qty_available}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              {isHi ? 'एडजस्टमेंट प्रकार' : 'Adjustment Type'}
            </label>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {ADJUSTMENT_KINDS.map((item) => {
                const active = kind === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setKind(item.id)}
                    className={`min-h-[40px] rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                      active
                        ? item.id === 'returned'
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                          : 'border-amber-300 bg-amber-50 text-amber-950'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {isHi ? item.labelHi : item.labelEn}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              {isHi ? 'मात्रा (Quantity)' : 'Quantity'}{' '}
              {selectedProduct ? `(${selectedProduct.unit})` : ''}
            </label>
            <input
              type="number"
              step="0.001"
              min="0.001"
              required
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-[#2563EB] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              {isHi ? 'कारण (अनिवार्य) *' : 'Mandatory Reason *'}
            </label>
            <textarea
              rows={2}
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={
                isHi
                  ? 'जैसे: ट्रांसपोर्ट में पैकेट फट गया / शेल्फ काउंट में कम मिला'
                  : 'e.g. Packet torn during unloading / Shelf audit variance'
              }
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-[#2563EB] focus:outline-none"
            />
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

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[42px] items-center rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              {isHi ? 'रद्द करें' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-[42px] items-center rounded-xl bg-[#0F172A] px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {saving
                ? isHi
                  ? 'सेव हो रहा है…'
                  : 'Recording…'
                : isHi
                  ? 'एडजस्टमेंट सेव करें'
                  : 'Record Adjustment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
