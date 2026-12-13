import React, {useEffect, useState} from 'react';
import {AlertCircle, UserPlus, X} from 'lucide-react';
import type {CustomerRecord} from '../../db/offlineDb';
import type {Language} from '../../i18n';
import {createOrUpdateCustomer} from '../../lib/khataEngine';

interface AddCustomerModalProps {
  open: boolean;
  onClose: () => void;
  editingCustomer?: CustomerRecord | null;
  language: Language;
  actorName: string;
  onSaved?: (customer: CustomerRecord) => void;
}

export const AddCustomerModal: React.FC<AddCustomerModalProps> = ({
  open,
  onClose,
  editingCustomer,
  language,
  actorName,
  onSaved,
}) => {
  const isHi = language === 'hi';
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [creditLimit, setCreditLimit] = useState('5000');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingCustomer) {
      setName(editingCustomer.name);
      setPhone(editingCustomer.phone);
      setAddress(editingCustomer.address ?? '');
      setCreditLimit(String(editingCustomer.credit_limit ?? 5000));
      setOpeningBalance(String(editingCustomer.khata_balance));
    } else {
      setName('');
      setPhone('');
      setAddress('');
      setCreditLimit('5000');
      setOpeningBalance('0');
    }
    setError(null);
  }, [open, editingCustomer]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const saved = await createOrUpdateCustomer({
        existingId: editingCustomer?.id,
        existingCustomerId: editingCustomer?.customer_id,
        name,
        phone,
        address,
        creditLimit: Number(creditLimit) || 5000,
        openingBalance: editingCustomer ? undefined : Number(openingBalance) || 0,
        actorName,
      });
      onSaved?.(saved);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save customer.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F172A]/45 p-3 backdrop-blur-xs sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="customer-modal-title"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB]">
              <UserPlus className="h-5 w-5" />
            </div>
            <div>
              <h3 id="customer-modal-title" className="font-display text-base font-bold text-[#0F172A]">
                {editingCustomer
                  ? isHi
                    ? 'ग्राहक जानकारी एडिट करें'
                    : 'Edit Customer'
                  : isHi
                    ? 'नया खाता ग्राहक जोड़ें'
                    : 'Add Khata Customer'}
              </h3>
              <p className="text-xs text-slate-500">
                {isHi ? 'उधार और WhatsApp बिल के लिए' : 'For Udhaar tracking & WhatsApp bills'}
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

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              {isHi ? 'ग्राहक का नाम *' : 'Customer Name *'}
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Sunita Kulkarni"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              {isHi ? 'मोबाइल नंबर (10 अंक, +91) *' : 'Mobile Number (10 digits, +91) *'}
            </label>
            <input
              type="tel"
              inputMode="numeric"
              required
              maxLength={10}
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
              placeholder="9890123401"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {isHi ? 'क्रेडिट लिमिट (₹)' : 'Credit Limit (₹)'}
              </label>
              <input
                type="number"
                min="0"
                step="100"
                value={creditLimit}
                onChange={(e) => setCreditLimit(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            {!editingCustomer && (
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {isHi ? 'पुराना बकाया (₹)' : 'Opening Udhaar (₹)'}
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={openingBalance}
                  onChange={(e) => setOpeningBalance(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-[#2563EB] focus:outline-none"
                />
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              {isHi ? 'पता (वैकल्पिक)' : 'Address (optional)'}
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Flat / Street / Locality"
              className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
            />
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

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {isHi ? 'रद्द करें' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[44px] rounded-xl bg-[#2563EB] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
            >
              {busy
                ? isHi
                  ? 'सेव हो रहा है…'
                  : 'Saving…'
                : editingCustomer
                  ? isHi
                    ? 'अपडेट करें'
                    : 'Update Customer'
                  : isHi
                    ? 'ग्राहक जोड़ें'
                    : 'Save Customer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
