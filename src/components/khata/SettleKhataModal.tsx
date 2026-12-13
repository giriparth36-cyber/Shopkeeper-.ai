import React, {useEffect, useState} from 'react';
import {AlertCircle, Banknote, CreditCard, QrCode, Wallet, X} from 'lucide-react';
import type {BusinessRecord, CustomerRecord} from '../../db/offlineDb';
import {formatINR, type Language} from '../../i18n';
import {recordKhataSettlement} from '../../lib/khataEngine';
import {round2} from '../../lib/posCheckoutEngine';
import {DynamicUpiQrCard} from '../pos/DynamicUpiQrCard';

interface SettleKhataModalProps {
  open: boolean;
  onClose: () => void;
  customer: CustomerRecord | null;
  business: BusinessRecord | null;
  language: Language;
  actorName: string;
  onSettled?: (amount: number, remaining: number) => void;
}

export const SettleKhataModal: React.FC<SettleKhataModalProps> = ({
  open,
  onClose,
  customer,
  business,
  language,
  actorName,
  onSettled,
}) => {
  const isHi = language === 'hi';
  const [amountInput, setAmountInput] = useState('');
  const [mode, setMode] = useState<'cash' | 'upi' | 'card'>('cash');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open && customer) {
      setAmountInput(String(round2(customer.khata_balance)));
      setMode('cash');
      setReference('');
      setNotes('');
      setError(null);
    }
  }, [open, customer]);

  if (!open || !customer) return null;

  const parsedAmount = Number(amountInput) || 0;
  const remainingPreview = round2(Math.max(0, customer.khata_balance - parsedAmount));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await recordKhataSettlement({
        customerId: customer.customer_id,
        amount: parsedAmount,
        mode,
        reference,
        notes,
        actorName,
      });
      onSettled?.(parsedAmount, res.remainingBalance);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Settlement failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F172A]/45 p-3 backdrop-blur-xs sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settle-khata-title"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-[#10B981]">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <h3 id="settle-khata-title" className="font-display text-base font-bold text-[#0F172A]">
                {isHi ? 'खाता जमा (उधार वसूली)' : 'Record Khata Settlement'}
              </h3>
              <p className="text-xs text-slate-500">
                {customer.name} · Pending {formatINR(customer.khata_balance)}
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

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-4">
          {/* Amount & Quick Partial/Full Presets */}
          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700">
                {isHi ? 'प्राप्त राशि (₹) *' : 'Amount Received (₹) *'}
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setAmountInput(String(round2(customer.khata_balance / 2)))}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                >
                  50% Partial
                </button>
                <button
                  type="button"
                  onClick={() => setAmountInput(String(round2(customer.khata_balance)))}
                  className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  Full {formatINR(customer.khata_balance)}
                </button>
              </div>
            </div>
            <input
              type="number"
              required
              min="1"
              max={customer.khata_balance}
              step="0.01"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              className="mt-1.5 min-h-[46px] w-full rounded-xl border border-slate-200 px-3.5 py-2 font-mono text-lg font-bold text-[#0F172A] tabular-nums focus:border-[#10B981] focus:outline-none"
            />
            <div className="mt-1 text-xs text-slate-500">
              {isHi ? 'जमा के बाद बकाया:' : 'Balance after settlement:'}{' '}
              <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                {formatINR(remainingPreview)}
              </span>
            </div>
          </div>

          {/* Payment Mode */}
          <div>
            <div className="text-xs font-semibold text-slate-700">
              {isHi ? 'भुगतान माध्यम' : 'Settlement Mode'}
            </div>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {(
                [
                  {id: 'cash' as const, icon: Banknote, label: 'Cash'},
                  {id: 'upi' as const, icon: QrCode, label: 'UPI'},
                  {id: 'card' as const, icon: CreditCard, label: 'Card'},
                ]
              ).map((m) => {
                const Icon = m.icon;
                const active = mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMode(m.id)}
                    className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                      active
                        ? 'border-[#10B981] bg-emerald-50 text-emerald-900'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {mode === 'upi' && parsedAmount > 0 && (
            <DynamicUpiQrCard
              upiId={business?.upi_id ?? ''}
              businessName={business?.name ?? 'StockSmart Store'}
              amount={parsedAmount}
              note={`Khata Settlement - ${customer.name}`}
              language={language}
            />
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {isHi ? 'रेफरेंस / UTR (वैकल्पिक)' : 'Reference / UTR (optional)'}
              </label>
              <input
                type="text"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="e.g. UPI-88412"
                className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 px-3 py-1.5 font-mono text-xs text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {isHi ? 'नोट (वैकल्पिक)' : 'Notes (optional)'}
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Monthly settlement"
                className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              />
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl bg-red-50 px-3 py-2.5 text-xs font-medium text-red-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {isHi ? 'रद्द करें' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={busy || parsedAmount <= 0}
              className="min-h-[44px] rounded-xl bg-[#10B981] px-5 py-2 text-xs font-bold text-white hover:bg-emerald-600 disabled:opacity-45"
            >
              {busy
                ? isHi
                  ? 'जमा हो रहा है…'
                  : 'Recording…'
                : `${isHi ? 'जमा दर्ज करें' : 'Confirm Settlement'} · ${formatINR(parsedAmount)}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
