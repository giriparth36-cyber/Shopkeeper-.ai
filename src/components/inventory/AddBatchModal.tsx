import React, {useEffect, useState} from 'react';
import {AlertCircle, CalendarPlus, X} from 'lucide-react';
import type {ProductRecord} from '../../db/offlineDb';
import type {Language} from '../../i18n';
import {addProductBatch} from '../../lib/inventoryEngine';

interface AddBatchModalProps {
  open: boolean;
  onClose: () => void;
  products: ProductRecord[];
  initialProductId?: string;
  language: Language;
  actorName: string;
}

export const AddBatchModal: React.FC<AddBatchModalProps> = ({
  open,
  onClose,
  products,
  initialProductId,
  language,
  actorName,
}) => {
  const isHi = language === 'hi';
  const [productId, setProductId] = useState(initialProductId ?? '');
  const [batchNumber, setBatchNumber] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [mfgDate, setMfgDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [quantity, setQuantity] = useState('10');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    const chosenId = initialProductId || products[0]?.product_id || '';
    const chosen = products.find((p) => p.product_id === chosenId);
    setProductId(chosenId);
    setBatchNumber('');
    setPurchasePrice(chosen ? String(chosen.purchase_price) : '');
    setMfgDate('');
    setExpiryDate('');
    setQuantity('10');
  }, [open, initialProductId, products]);

  if (!open) return null;

  const handleProductChange = (nextId: string) => {
    setProductId(nextId);
    const chosen = products.find((p) => p.product_id === nextId);
    if (chosen) {
      setPurchasePrice(String(chosen.purchase_price));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!productId) {
      setError(isHi ? 'प्रोडक्ट चुनें।' : 'Select a product.');
      return;
    }

    setSaving(true);
    try {
      await addProductBatch({
        productId,
        batchNumber,
        purchasePrice: Number(purchasePrice),
        mfgDate: mfgDate || undefined,
        expiryDate,
        quantity: Number(quantity),
        actorName,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add batch.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-batch-title"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB]">
              <CalendarPlus className="h-5 w-5" />
            </div>
            <div>
              <h2 id="add-batch-title" className="font-display text-base font-bold text-[#0F172A]">
                {isHi ? 'नया बैच जोड़ें (FEFO)' : 'Add Product Batch'}
              </h2>
              <p className="text-xs text-slate-500">
                {isHi
                  ? 'असली बैच खरीद मूल्य और एक्सपायरी के साथ स्टॉक जोड़ें।'
                  : 'Tracks batch-specific purchase COGS and FEFO expiry deduction.'}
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
              {isHi ? 'प्रोडक्ट *' : 'Product *'}
            </label>
            <select
              value={productId}
              onChange={(e) => handleProductChange(e.target.value)}
              className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
            >
              {products.map((p) => (
                <option key={p.product_id} value={p.product_id}>
                  {p.name} ({p.unit})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {isHi ? 'बैच नंबर *' : 'Batch Number *'}
              </label>
              <input
                type="text"
                required
                value={batchNumber}
                onChange={(e) => setBatchNumber(e.target.value.toUpperCase())}
                placeholder="BCH-2026-01"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm uppercase focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {isHi ? 'मात्रा *' : 'Quantity *'}
              </label>
              <input
                type="number"
                step="0.001"
                min="0.001"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-[#2563EB] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              {isHi ? 'बैच खरीद रेट (₹) *' : 'Batch Purchase Price (₹) *'}
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              required
              value={purchasePrice}
              onChange={(e) => setPurchasePrice(e.target.value)}
              className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-[#2563EB] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {isHi ? 'Mfg तारीख' : 'Mfg Date'}
              </label>
              <input
                type="date"
                value={mfgDate}
                onChange={(e) => setMfgDate(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {isHi ? 'एक्सपायरी तारीख *' : 'Expiry Date *'}
              </label>
              <input
                type="date"
                required
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm focus:border-[#2563EB] focus:outline-none"
              />
            </div>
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
              {saving ? (isHi ? 'सेव हो रहा है…' : 'Saving…') : isHi ? 'बैच सेव करें' : 'Add Batch'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
