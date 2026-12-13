import React, {useMemo, useState} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Database,
  Edit3,
  Phone,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  Truck,
  Wallet,
} from 'lucide-react';
import {loadSampleStoreData} from '../../db/demoData';
import {offlineDb, type SupplierRecord} from '../../db/offlineDb';
import {formatINR, type Language} from '../../i18n';
import {deleteSupplier} from '../../lib/purchaseEngine';
import {AddSupplierModal} from '../suppliers/AddSupplierModal';
import {SupplierPaymentModal} from '../suppliers/SupplierPaymentModal';

interface SuppliersViewProps {
  language: Language;
  actorName: string;
  onOpenPurchasesTab?: () => void;
}

export const SuppliersView: React.FC<SuppliersViewProps> = ({
  language,
  actorName,
  onOpenPurchasesTab,
}) => {
  const isHi = language === 'hi';
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSupplierId, setSelectedSupplierId] = useState('');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<SupplierRecord | null>(null);
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [loadingSample, setLoadingSample] = useState(false);

  const data = useLiveQuery(async () => {
    const [suppliers, purchases, payments] = await Promise.all([
      offlineDb.suppliers.orderBy('name').toArray(),
      offlineDb.purchases.orderBy('created_at').reverse().toArray(),
      offlineDb.payments
        .where('party_type')
        .equals('supplier')
        .reverse()
        .sortBy('created_at'),
    ]);
    return {suppliers, purchases, payments};
  }, []);

  const filteredSuppliers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (data?.suppliers ?? []).filter((s) => {
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.phone.includes(q) ||
        (s.gstin?.toLowerCase().includes(q) ?? false) ||
        (s.city?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [data?.suppliers, searchQuery]);

  const activeSupplier: SupplierRecord | null = useMemo(() => {
    if (!data?.suppliers || data.suppliers.length === 0) return null;
    if (selectedSupplierId) {
      const found = data.suppliers.find((s) => s.supplier_id === selectedSupplierId);
      if (found) return found;
    }
    return filteredSuppliers[0] ?? data.suppliers[0] ?? null;
  }, [data?.suppliers, filteredSuppliers, selectedSupplierId]);

  const supplierHistory = useMemo(() => {
    if (!activeSupplier || !data) return {purchases: [], payments: []};
    return {
      purchases: data.purchases.filter((p) => p.supplier_id === activeSupplier.supplier_id),
      payments: data.payments.filter((p) => p.party_id === activeSupplier.supplier_id),
    };
  }, [activeSupplier, data]);

  if (data === undefined) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          ))}
        </div>
        <div className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      </div>
    );
  }

  const totalPayable = data.suppliers.reduce((sum, s) => sum + s.balance_payable, 0);
  const totalPurchased = data.purchases.reduce((sum, p) => sum + p.total_amount, 0);
  const totalPaidOut = data.payments.reduce((sum, p) => sum + p.amount, 0);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const handleDelete = async (supplier: SupplierRecord) => {
    await deleteSupplier(supplier, actorName);
    setConfirmDeleteId(null);
    if (selectedSupplierId === supplier.supplier_id) {
      setSelectedSupplierId('');
    }
    showToast(isHi ? `${supplier.name} हटाया गया` : `Removed supplier ${supplier.name}`);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#0F172A]">
            {isHi ? 'सप्लायर और डिस्ट्रीब्यूटर प्रबंधन' : 'Suppliers & Distributors'}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {isHi
              ? 'सप्लायर का GSTIN, बकाया देय राशि, खरीद इतिहास और भुगतान रिकॉर्ड करें।'
              : 'Manage suppliers, GSTIN records, outstanding payables, purchase history, and outgoing payments.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenPurchasesTab && (
            <button
              type="button"
              onClick={onOpenPurchasesTab}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-50 whitespace-nowrap"
            >
              <ShoppingCart className="h-4 w-4 text-[#2563EB]" />
              <span>{isHi ? 'नई खरीद / AI बिल स्कैन' : 'New Purchase / AI OCR'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setEditingSupplier(null);
              setAddModalOpen(true);
            }}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1D4ED8] whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>{isHi ? 'नया सप्लायर जोड़ें' : 'Add Supplier'}</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-xs text-slate-500">{isHi ? 'कुल देय बकाया' : 'Outstanding Payables'}</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#F59E0B] tabular-nums">
            {formatINR(totalPayable)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-xs text-slate-500">{isHi ? 'कुल सप्लायर' : 'Total Suppliers'}</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#0F172A] tabular-nums">
            {data.suppliers.length}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-xs text-slate-500">{isHi ? 'कुल खरीद बिल' : 'Total Purchases'}</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#0F172A] tabular-nums">
            {formatINR(totalPurchased)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-xs text-slate-500">{isHi ? 'कुल भुगतान किया' : 'Total Paid Out'}</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#10B981] tabular-nums">
            {formatINR(totalPaidOut)}
          </div>
        </div>
      </div>

      {toast && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{toast}</span>
        </div>
      )}

      {data.suppliers.length === 0 ? (
        <section className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-[#2563EB]">
            <Truck className="h-6 w-6" />
          </div>
          <h3 className="mt-4 font-display text-lg font-bold text-[#0F172A]">
            {isHi ? 'अभी कोई सप्लायर नहीं जुड़ा है' : 'No Suppliers Added Yet'}
          </h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
            {isHi
              ? 'अपने होलसेल डिस्ट्रीब्यूटर जोड़ें या सैंपल डेटा लोड करें।'
              : 'Add your wholesale suppliers and distributors to track purchases, GSTIN, and payables.'}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setEditingSupplier(null);
                setAddModalOpen(true);
              }}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1D4ED8]"
            >
              <Plus className="h-4 w-4" />
              {isHi ? 'पहला सप्लायर जोड़ें' : 'Add First Supplier'}
            </button>
            <button
              type="button"
              disabled={loadingSample}
              onClick={async () => {
                setLoadingSample(true);
                try {
                  await loadSampleStoreData();
                } finally {
                  setLoadingSample(false);
                }
              }}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-[#0F172A] hover:bg-slate-50"
            >
              <Database className="h-4 w-4 text-slate-500" />
              {loadingSample ? 'Loading…' : 'Load Sample Store Data'}
            </button>
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Left: Supplier List */}
          <section className="rounded-2xl border border-slate-200 bg-white lg:col-span-5">
            <div className="border-b border-slate-100 p-4">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={isHi ? 'सप्लायर नाम, फोन या GSTIN खोजें…' : 'Search supplier, phone, GSTIN…'}
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pr-3 pl-9 text-sm text-[#0F172A] focus:border-[#2563EB] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <ul className="divide-y divide-slate-100">
              {filteredSuppliers.map((sup) => {
                const isSelected = activeSupplier?.supplier_id === sup.supplier_id;
                return (
                  <li key={sup.supplier_id}>
                    <button
                      type="button"
                      onClick={() => setSelectedSupplierId(sup.supplier_id)}
                      className={`flex min-h-[70px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors ${
                        isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-[#0F172A]">
                          {sup.name}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1 font-mono">
                            <Phone className="h-3 w-3" />
                            {sup.phone}
                          </span>
                          {sup.gstin && <span className="font-mono text-[11px]">{sup.gstin}</span>}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div
                          className={`font-mono text-sm font-bold tabular-nums ${
                            sup.balance_payable > 0 ? 'text-[#F59E0B]' : 'text-[#10B981]'
                          }`}
                        >
                          {formatINR(sup.balance_payable)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {sup.balance_payable > 0 ? (isHi ? 'देय' : 'Payable') : isHi ? 'चुक्ता' : 'Cleared'}
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Right: Supplier Detail, Purchase History & Payments */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-7">
            {activeSupplier && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-display text-lg font-bold text-[#0F172A]">
                        {activeSupplier.name}
                      </h3>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSupplier(activeSupplier);
                          setAddModalOpen(true);
                        }}
                        aria-label="Edit supplier"
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#0F172A]"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      {confirmDeleteId === activeSupplier.supplier_id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleDelete(activeSupplier)}
                            className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-semibold text-white"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-600"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(activeSupplier.supplier_id)}
                          aria-label="Delete supplier"
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                      <span className="font-mono">+91 {activeSupplier.phone}</span>
                      {activeSupplier.contact_person && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{activeSupplier.contact_person}</span>
                        </>
                      )}
                      {activeSupplier.gstin && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">GSTIN {activeSupplier.gstin}</span>
                        </>
                      )}
                      {(activeSupplier.address || activeSupplier.city) && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            {[activeSupplier.address, activeSupplier.city].filter(Boolean).join(', ')}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="text-left sm:text-right">
                    <div className="text-xs text-slate-500">
                      {isHi ? 'देय बकाया' : 'Outstanding Balance'}
                    </div>
                    <div
                      className={`font-mono text-2xl font-bold tabular-nums ${
                        activeSupplier.balance_payable > 0 ? 'text-[#F59E0B]' : 'text-[#10B981]'
                      }`}
                    >
                      {formatINR(activeSupplier.balance_payable)}
                    </div>
                  </div>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => setPayModalOpen(true)}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-bold text-white hover:bg-[#1D4ED8]"
                  >
                    <Wallet className="h-4 w-4" />
                    <span>{isHi ? 'सप्लायर भुगतान दर्ज करें' : 'Record Supplier Payment'}</span>
                  </button>
                </div>

                {/* Purchase History */}
                <div>
                  <h4 className="font-display text-sm font-bold text-[#0F172A]">
                    {isHi ? 'खरीद बिल इतिहास' : 'Purchase Invoices History'} (
                    {supplierHistory.purchases.length})
                  </h4>
                  {supplierHistory.purchases.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-500">
                      {isHi ? 'अभी कोई खरीद बिल दर्ज नहीं है।' : 'No purchase invoices recorded for this supplier yet.'}
                    </p>
                  ) : (
                    <ul className="mt-2 divide-y divide-slate-100">
                      {supplierHistory.purchases.map((pur) => (
                        <li key={pur.purchase_id} className="flex items-center justify-between gap-3 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-[#F59E0B]">
                              <ArrowUpRight className="h-4 w-4" />
                            </div>
                            <div>
                              <div className="font-mono text-xs font-bold text-[#0F172A]">
                                {pur.invoice_number}
                              </div>
                              <div className="text-xs text-slate-500">
                                {pur.invoice_date} · {pur.payment_status.toUpperCase()}
                                {pur.source === 'ai_ocr' ? ' · AI OCR' : ''}
                              </div>
                            </div>
                          </div>
                          <div className="text-right font-mono text-sm font-bold text-[#0F172A] tabular-nums">
                            {formatINR(pur.total_amount)}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Outgoing Payments History */}
                <div className="border-t border-slate-100 pt-4">
                  <h4 className="font-display text-sm font-bold text-[#0F172A]">
                    {isHi ? 'सप्लायर भुगतान इतिहास' : 'Recorded Payments'} (
                    {supplierHistory.payments.length})
                  </h4>
                  {supplierHistory.payments.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-500">
                      {isHi ? 'अभी कोई भुगतान दर्ज नहीं है।' : 'No supplier payments recorded yet.'}
                    </p>
                  ) : (
                    <ul className="mt-2 divide-y divide-slate-100">
                      {supplierHistory.payments.map((pay) => (
                        <li key={pay.payment_id} className="flex items-center justify-between gap-3 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-[#10B981]">
                              <ArrowDownLeft className="h-4 w-4" />
                            </div>
                            <div>
                              <div className="text-xs font-semibold text-[#0F172A]">
                                Paid via {pay.mode.toUpperCase()}
                                {pay.reference ? ` · ${pay.reference}` : ''}
                              </div>
                              <div className="text-xs text-slate-500">
                                {pay.notes || 'Supplier settlement'} ·{' '}
                                {new Date(pay.created_at).toLocaleDateString()}
                              </div>
                            </div>
                          </div>
                          <div className="font-mono text-sm font-bold text-[#10B981] tabular-nums">
                            -{formatINR(pay.amount)}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      <AddSupplierModal
        open={addModalOpen}
        onClose={() => {
          setAddModalOpen(false);
          setEditingSupplier(null);
        }}
        editingSupplier={editingSupplier}
        language={language}
        actorName={actorName}
        onSaved={(saved) => {
          setSelectedSupplierId(saved.supplier_id);
          showToast(isHi ? `${saved.name} सेव हुआ` : `Saved supplier ${saved.name}`);
        }}
      />

      <SupplierPaymentModal
        open={payModalOpen}
        onClose={() => setPayModalOpen(false)}
        supplier={activeSupplier}
        language={language}
        actorName={actorName}
        onPaid={(amt, rem) =>
          showToast(
            isHi
              ? `${formatINR(amt)} भुगतान दर्ज · शेष ${formatINR(rem)}`
              : `Recorded ${formatINR(amt)} payment · Remaining payable ${formatINR(rem)}`,
          )
        }
      />
    </div>
  );
};
