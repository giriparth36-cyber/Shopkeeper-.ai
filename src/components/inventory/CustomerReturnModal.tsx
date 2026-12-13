import React, {useEffect, useState} from 'react';
import {AlertCircle, CheckCircle2, RotateCcw, ShieldAlert, X} from 'lucide-react';
import type {ProductRecord} from '../../db/offlineDb';
import type {Language} from '../../i18n';
import {recordCustomerReturn} from '../../lib/inventoryEngine';

interface CustomerReturnModalProps {
  open: boolean;
  onClose: () => void;
  products: ProductRecord[];
  initialProductId?: string;
  language: Language;
  actorName: string;
}

export const CustomerReturnModal: React.FC<CustomerReturnModalProps> = ({
  open,
  onClose,
  products,
  initialProductId,
  language,
  actorName,
}) => {
  const isHi = language === 'hi';
  const [productId, setProductId] = useState(initialProductId ?? '');
  const [qty, setQty] = useState('1');
  const [condition, setCondition] = useState<'sellable' | 'damaged' | 'expired'>('sellable');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [refundAmount, setRefundAmount] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    const chosenId = initialProductId || products[0]?.product_id || '';
    setProductId(chosenId);
    setQty('1');
    setCondition('sellable');
    setInvoiceNumber('');
    const chosen = products.find((p) => p.product_id === chosenId);
    setRefundAmount(chosen ? String(chosen.selling_price) : '0');
    setReason('');
  }, [open, initialProductId, products]);

  if (!open) return null;

  const selectedProduct = products.find((p) => p.product_id === productId);

  const handleProductOrQtyChange = (nextProdId: string, nextQtyStr: string) => {
    setProductId(nextProdId);
    setQty(nextQtyStr);
    const prod = products.find((p) => p.product_id === nextProdId);
    const numQty = Number(nextQtyStr);
    if (prod && Number.isFinite(numQty) && numQty > 0) {
      setRefundAmount(String(Number((prod.selling_price * numQty).toFixed(2))));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!productId) {
      setError(isHi ? 'प्रोडक्ट चुनें।' : 'Please select a product.');
      return;
    }

    setSaving(true);
    try {
      await recordCustomerReturn({
        productId,
        qty: Number(qty),
        condition,
        invoiceNumber: invoiceNumber || undefined,
        refundAmount: Number(refundAmount || 0),
        reason,
        actorName,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not log customer return.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="customer-return-title"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB]">
              <RotateCcw className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="customer-return-title"
                className="font-display text-base font-bold text-[#0F172A]"
              >
                {isHi ? 'ग्राहक वापसी (Customer Return)' : 'Customer Return'}
              </h2>
              <p className="text-xs text-slate-500">
                {isHi
                  ? 'सिर्फ "Sellable" आइटम ही स्टॉक में वापस जुड़ते हैं।'
                  : 'Only items marked Sellable are restocked; damaged/expired are logged separately.'}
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
              {isHi ? 'प्रोडक्ट चुनें' : 'Returned Product'}
            </label>
            <select
              value={productId}
              onChange={(e) => handleProductOrQtyChange(e.target.value, qty)}
              className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
            >
              {products.map((p) => (
                <option key={p.product_id} value={p.product_id}>
                  {p.name} (₹{p.selling_price}/{p.unit})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {isHi ? 'मात्रा' : 'Quantity'} {selectedProduct ? `(${selectedProduct.unit})` : ''}
              </label>
              <input
                type="number"
                step="0.001"
                min="0.001"
                required
                value={qty}
                onChange={(e) => handleProductOrQtyChange(productId, e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {isHi ? 'रिफंड राशि (₹)' : 'Refund Amount (₹)'}
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={refundAmount}
                onChange={(e) => setRefundAmount(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-[#2563EB] focus:outline-none"
              />
            </div>
          </div>

          {/* Condition Selector — Enforces Sellable-Only Restocking */}
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              {isHi ? 'आइटम की स्थिति (Condition)' : 'Returned Item Condition'}
            </label>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {(
                [
                  {id: 'sellable', label: isHi ? 'बेचने योग्य' : 'Sellable'},
                  {id: 'damaged', label: isHi ? 'खराब' : 'Damaged'},
                  {id: 'expired', label: isHi ? 'एक्सपायर्ड' : 'Expired'},
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCondition(opt.id)}
                  className={`min-h-[40px] rounded-xl border px-2 py-2 text-xs font-semibold transition-colors ${
                    condition === opt.id
                      ? opt.id === 'sellable'
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                        : 'border-red-300 bg-red-50 text-red-900'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div
              className={`mt-2 flex items-start gap-2 rounded-xl px-3 py-2 text-xs font-medium ${
                condition === 'sellable'
                  ? 'bg-emerald-50 text-emerald-900'
                  : 'bg-amber-50 text-amber-950'
              }`}
            >
              {condition === 'sellable' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
              ) : (
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
              )}
              <span>
                {condition === 'sellable'
                  ? isHi
                    ? 'यह आइटम बेचने योग्य स्टॉक में वापस जोड़ा जाएगा।'
                    : 'Will restock back into sellable inventory.'
                  : isHi
                    ? 'यह अलग से लॉग होगा — बेचने योग्य स्टॉक में नहीं जुड़ेगा।'
                    : 'Logged separately in product_returns without inflating sellable stock.'}
              </span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              {isHi ? 'बिल नंबर (वैकल्पिक)' : 'Original Invoice # (Optional)'}
            </label>
            <input
              type="text"
              value={invoiceNumber}
              onChange={(e) => setInvoiceNumber(e.target.value)}
              placeholder="SS-2026-0101"
              className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 px-3 py-1.5 font-mono text-sm focus:border-[#2563EB] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              {isHi ? 'वापसी का कारण *' : 'Return Reason *'}
            </label>
            <textarea
              rows={2}
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={
                isHi ? 'जैसे: गलत साइज़ / सील टूटी हुई थी' : 'e.g. Customer bought wrong pack / Seal broken'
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
              className="inline-flex min-h-[42px] items-center rounded-xl bg-[#2563EB] px-5 py-2 text-sm font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
            >
              {saving
                ? isHi
                  ? 'सेव हो रहा है…'
                  : 'Logging…'
                : isHi
                  ? 'रिटर्न लॉग करें'
                  : 'Record Return'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
