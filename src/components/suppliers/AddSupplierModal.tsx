import React, {useEffect, useState} from 'react';
import {AlertCircle, Truck, X} from 'lucide-react';
import type {SupplierRecord} from '../../db/offlineDb';
import type {Language} from '../../i18n';
import {createOrUpdateSupplier} from '../../lib/purchaseEngine';

interface AddSupplierModalProps {
  open: boolean;
  onClose: () => void;
  editingSupplier?: SupplierRecord | null;
  language: Language;
  actorName: string;
  onSaved?: (supplier: SupplierRecord) => void;
}

export const AddSupplierModal: React.FC<AddSupplierModalProps> = ({
  open,
  onClose,
  editingSupplier,
  language,
  actorName,
  onSaved,
}) => {
  const isHi = language === 'hi';
  const [name, setName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [gstin, setGstin] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingSupplier) {
      setName(editingSupplier.name);
      setContactPerson(editingSupplier.contact_person ?? '');
      setPhone(editingSupplier.phone);
      setGstin(editingSupplier.gstin ?? '');
      setAddress(editingSupplier.address ?? '');
      setCity(editingSupplier.city ?? '');
      setOpeningBalance(String(editingSupplier.opening_balance ?? 0));
    } else {
      setName('');
      setContactPerson('');
      setPhone('');
      setGstin('');
      setAddress('');
      setCity('');
      setOpeningBalance('0');
    }
    setError(null);
  }, [open, editingSupplier]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const saved = await createOrUpdateSupplier({
        existingId: editingSupplier?.id,
        existingSupplierId: editingSupplier?.supplier_id,
        name,
        contactPerson,
        phone,
        gstin,
        address,
        city,
        openingBalance: editingSupplier ? undefined : Number(openingBalance) || 0,
        actorName,
      });
      onSaved?.(saved);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save supplier.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F172A]/45 p-3 backdrop-blur-xs sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="supplier-modal-title"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB]">
              <Truck className="h-5 w-5" />
            </div>
            <div>
              <h3 id="supplier-modal-title" className="font-display text-base font-bold text-[#0F172A]">
                {editingSupplier
                  ? isHi
                    ? 'सप्लायर एडिट करें'
                    : 'Edit Supplier'
                  : isHi
                    ? 'नया सप्लायर जोड़ें'
                    : 'Add Supplier / Distributor'}
              </h3>
              <p className="text-xs text-slate-500">
                {isHi ? 'होलसेल खरीद और बकाया हिसाब के लिए' : 'For purchase invoices & payables tracking'}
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
              {isHi ? 'सप्लायर / फर्म का नाम *' : 'Supplier / Distributor Name *'}
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Mahalaxmi Wholesale Distributors"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {isHi ? 'मोबाइल नंबर (10 अंक) *' : 'Phone (10 digits) *'}
              </label>
              <input
                type="tel"
                inputMode="numeric"
                required
                maxLength={10}
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="9822104455"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {isHi ? 'GSTIN (वैकल्पिक)' : 'GSTIN (optional)'}
              </label>
              <input
                type="text"
                maxLength={15}
                value={gstin}
                onChange={(e) => setGstin(e.target.value.toUpperCase())}
                placeholder="27AADCM9081K1Z2"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {isHi ? 'संपर्क व्यक्ति' : 'Contact Person'}
              </label>
              <input
                type="text"
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
                placeholder="e.g. Suresh Agarwal"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {isHi ? 'शहर (City)' : 'City'}
              </label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Pune"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              {isHi ? 'पता (Address)' : 'Address'}
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Market Yard / Wholesale Complex"
              className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
            />
          </div>

          {!editingSupplier && (
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {isHi ? 'पुराना देय बकाया (Opening Balance ₹)' : 'Opening Payable Balance (₹)'}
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
              disabled={busy}
              className="min-h-[44px] rounded-xl bg-[#2563EB] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
            >
              {busy
                ? isHi
                  ? 'सेव हो रहा है…'
                  : 'Saving…'
                : editingSupplier
                  ? isHi
                    ? 'अपडेट करें'
                    : 'Update Supplier'
                  : isHi
                    ? 'सप्लायर सेव करें'
                    : 'Save Supplier'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
