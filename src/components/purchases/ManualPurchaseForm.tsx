import React, {useMemo, useState} from 'react';
import {AlertCircle, CheckCircle2, Plus, Save, Trash2, UserPlus} from 'lucide-react';
import type {ProductRecord, SupplierRecord} from '../../db/offlineDb';
import {formatINR, type Language} from '../../i18n';
import {
  calculatePurchaseTotals,
  savePurchaseTransaction,
  type PurchaseLineInput,
} from '../../lib/purchaseEngine';
import {AddSupplierModal} from '../suppliers/AddSupplierModal';

interface ManualPurchaseFormProps {
  products: ProductRecord[];
  suppliers: SupplierRecord[];
  language: Language;
  actorName: string;
  activeBusinessId: string;
  onSaved?: () => void;
}

interface DraftLine extends PurchaseLineInput {
  key: string;
}

function makeEmptyLine(firstProduct?: ProductRecord): DraftLine {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    product_id: firstProduct?.product_id ?? 'NEW',
    product_name: firstProduct?.name ?? '',
    selling_price: firstProduct?.selling_price ?? 0,
    unit: firstProduct?.unit ?? 'Piece',
    qty: 1,
    purchase_price: firstProduct?.purchase_price ?? 0,
    discount_amount: 0,
    gst_rate: firstProduct?.gst_rate ?? 5,
    batch_number: '',
    mfg_date: '',
    expiry_date: '',
  };
}

export const ManualPurchaseForm: React.FC<ManualPurchaseFormProps> = ({
  products,
  suppliers,
  language,
  actorName,
  activeBusinessId,
  onSaved,
}) => {
  const isHi = language === 'hi';
  const [supplierId, setSupplierId] = useState(suppliers[0]?.supplier_id ?? '');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().slice(0, 10));
  const [paidAmount, setPaidAmount] = useState('0');
  const [paymentMode, setPaymentMode] = useState<'cash' | 'upi' | 'bank'>('bank');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftLine[]>(() => [makeEmptyLine(products[0])]);

  const [addSupplierOpen, setAddSupplierOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const effectiveSupplierId = supplierId || suppliers[0]?.supplier_id || '';
  const totals = useMemo(() => calculatePurchaseTotals(lines), [lines]);

  const updateLine = (key: string, patch: Partial<DraftLine>) => {
    setLines((prev) => prev.map((line) => (line.key === key ? {...line, ...patch} : line)));
  };

  const handleSelectProduct = (key: string, productId: string) => {
    if (productId === 'NEW') {
      updateLine(key, {product_id: 'NEW', product_name: ''});
      return;
    }
    const prod = products.find((p) => p.product_id === productId);
    if (!prod) return;
    updateLine(key, {
      product_id: prod.product_id,
      product_name: prod.name,
      purchase_price: prod.purchase_price,
      selling_price: prod.selling_price,
      gst_rate: prod.gst_rate,
      unit: prod.unit,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setBusy(true);

    try {
      const saved = await savePurchaseTransaction({
        businessId: activeBusinessId,
        supplierId: effectiveSupplierId,
        invoiceNumber,
        invoiceDate,
        paidAmount: Number(paidAmount) || 0,
        paymentMode,
        notes,
        source: 'manual',
        lines,
        actorName,
      });

      setInvoiceNumber('');
      setPaidAmount('0');
      setNotes('');
      setLines([makeEmptyLine(products[0])]);
      setSuccessMsg(
        isHi
          ? `खरीद बिल ${saved.invoice_number} सेव हुआ — स्टॉक, बैच और सप्लायर खाता अपडेट हो गए।`
          : `Saved purchase ${saved.invoice_number} (${formatINR(saved.total_amount)}) — stock, batches & supplier balance updated.`,
      );
      onSaved?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save purchase.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
      {/* Header Metadata Grid */}
      <div className="grid grid-cols-1 gap-3.5 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-700">
              {isHi ? 'सप्लायर चुनें *' : 'Supplier *'}
            </label>
            <button
              type="button"
              onClick={() => setAddSupplierOpen(true)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline"
            >
              <UserPlus className="h-3 w-3" />
              {isHi ? 'नया' : 'New'}
            </button>
          </div>
          <select
            required
            value={effectiveSupplierId}
            onChange={(e) => setSupplierId(e.target.value)}
            className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
          >
            <option value="">{isHi ? '-- सप्लायर चुनें --' : '-- Select Supplier --'}</option>
            {suppliers.map((s) => (
              <option key={s.supplier_id} value={s.supplier_id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700">
            {isHi ? 'सप्लायर इनवॉइस नंबर *' : 'Invoice Number *'}
          </label>
          <input
            type="text"
            required
            value={invoiceNumber}
            onChange={(e) => setInvoiceNumber(e.target.value)}
            placeholder="e.g. MWD/26-27/1104"
            className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700">
            {isHi ? 'बिल तारीख *' : 'Invoice Date *'}
          </label>
          <input
            type="date"
            required
            value={invoiceDate}
            onChange={(e) => setInvoiceDate(e.target.value)}
            className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
          />
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-700">
              {isHi ? 'अभी दिया गया भुगतान (₹)' : 'Paid Upfront (₹)'}
            </label>
            <button
              type="button"
              onClick={() => setPaidAmount(String(totals.grandTotal))}
              className="text-[11px] font-semibold text-[#10B981] hover:underline"
            >
              Mark Paid
            </button>
          </div>
          <div className="mt-1 flex gap-1.5">
            <input
              type="number"
              min="0"
              step="0.01"
              value={paidAmount}
              onChange={(e) => setPaidAmount(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-[#2563EB] focus:outline-none"
            />
            <select
              value={paymentMode}
              onChange={(e) => setPaymentMode(e.target.value as 'cash' | 'upi' | 'bank')}
              className="min-h-[42px] w-24 shrink-0 rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold text-[#0F172A]"
            >
              <option value="bank">Bank</option>
              <option value="upi">UPI</option>
              <option value="cash">Cash</option>
            </select>
          </div>
        </div>
      </div>

      {/* Line Items Builder */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
          <h3 className="font-display text-base font-bold text-[#0F172A]">
            {isHi ? 'खरीद आइटम, बैच और एक्सपायरी' : 'Purchase Line Items, Batch & Expiry'}
          </h3>
          <button
            type="button"
            onClick={() => setLines((prev) => [...prev, makeEmptyLine(products[0])])}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-[#2563EB] hover:bg-blue-100"
          >
            <Plus className="h-3.5 w-3.5" />
            {isHi ? 'पंक्ति जोड़ें' : 'Add Line Item'}
          </button>
        </div>

        <div className="space-y-3">
          {lines.map((line, idx) => {
            const gross = line.qty * line.purchase_price;
            const taxable = Math.max(0, gross - line.discount_amount);
            const lineTotal = taxable * (1 + line.gst_rate / 100);
            return (
              <div
                key={line.key}
                className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
                  <span className="font-mono text-xs font-bold text-slate-500">
                    Item #{idx + 1} · Total {formatINR(lineTotal)}
                  </span>
                  {lines.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setLines((prev) => prev.filter((l) => l.key !== line.key))}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-600">Product</label>
                    <select
                      value={line.product_id}
                      onChange={(e) => handleSelectProduct(line.key, e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-[#0F172A]"
                    >
                      <option value="NEW">+ Create New Product</option>
                      {products.map((p) => (
                        <option key={p.product_id} value={p.product_id}>
                          {p.name} ({p.stock_qty} {p.unit})
                        </option>
                      ))}
                    </select>
                    {line.product_id === 'NEW' && (
                      <input
                        type="text"
                        required
                        value={line.product_name}
                        onChange={(e) => updateLine(line.key, {product_name: e.target.value})}
                        placeholder="New product name"
                        className="mt-1.5 min-h-[38px] w-full rounded-xl border border-blue-200 bg-white px-2.5 text-xs text-[#0F172A]"
                      />
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">Qty *</label>
                    <input
                      type="number"
                      required
                      min="0.001"
                      step="0.001"
                      value={line.qty}
                      onChange={(e) => updateLine(line.key, {qty: Number(e.target.value) || 0})}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-2.5 font-mono text-xs tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">
                      Buy Price (₹) *
                    </label>
                    <input
                      type="number"
                      required
                      min="0"
                      step="0.01"
                      value={line.purchase_price}
                      onChange={(e) =>
                        updateLine(line.key, {purchase_price: Number(e.target.value) || 0})
                      }
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-2.5 font-mono text-xs tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">Disc (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={line.discount_amount}
                      onChange={(e) =>
                        updateLine(line.key, {discount_amount: Number(e.target.value) || 0})
                      }
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-2.5 font-mono text-xs tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">GST %</label>
                    <select
                      value={line.gst_rate}
                      onChange={(e) => updateLine(line.key, {gst_rate: Number(e.target.value)})}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-2.5 font-mono text-xs"
                    >
                      {[0, 5, 12, 18, 28].map((r) => (
                        <option key={r} value={r}>
                          {r}%
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Batch / Mfg / Expiry Row */}
                <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500">
                      Batch No (optional)
                    </label>
                    <input
                      type="text"
                      value={line.batch_number ?? ''}
                      onChange={(e) => updateLine(line.key, {batch_number: e.target.value})}
                      placeholder="e.g. B-2026-09"
                      className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-200 bg-white px-2.5 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500">Mfg Date</label>
                    <input
                      type="date"
                      value={line.mfg_date ?? ''}
                      onChange={(e) => updateLine(line.key, {mfg_date: e.target.value})}
                      className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-200 bg-white px-2.5 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500">
                      Expiry Date (FEFO)
                    </label>
                    <input
                      type="date"
                      value={line.expiry_date ?? ''}
                      onChange={(e) => updateLine(line.key, {expiry_date: e.target.value})}
                      className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-200 bg-white px-2.5 font-mono text-xs"
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Totals & Save Action */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-600">
            <span>
              Subtotal:{' '}
              <strong className="font-mono text-[#0F172A] tabular-nums">
                {formatINR(totals.subtotal)}
              </strong>
            </span>
            {totals.totalDiscount > 0 && (
              <span>
                Discount:{' '}
                <strong className="font-mono text-[#10B981] tabular-nums">
                  -{formatINR(totals.totalDiscount)}
                </strong>
              </span>
            )}
            <span>
              GST:{' '}
              <strong className="font-mono text-[#0F172A] tabular-nums">
                {formatINR(totals.gstAmount)}
              </strong>
            </span>
            <span>
              Grand Total:{' '}
              <strong className="font-mono text-base text-[#0F172A] tabular-nums">
                {formatINR(totals.grandTotal)}
              </strong>
            </span>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            <span>
              {busy
                ? isHi
                  ? 'स्टॉक अपडेट हो रहा है…'
                  : 'Saving Purchase…'
                : isHi
                  ? 'खरीद सेव करें और स्टॉक बढ़ाएं'
                  : 'Save Purchase & Update Stock'}
            </span>
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div
            role="status"
            className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-900"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
            <span>{successMsg}</span>
          </div>
        )}
      </div>

      <AddSupplierModal
        open={addSupplierOpen}
        onClose={() => setAddSupplierOpen(false)}
        language={language}
        actorName={actorName}
        onSaved={(sup) => setSupplierId(sup.supplier_id)}
      />
    </form>
  );
};
