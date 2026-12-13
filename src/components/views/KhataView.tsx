import React, {useMemo, useState} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BookOpenText,
  CheckCircle2,
  Database,
  Edit3,
  MessageCircle,
  Phone,
  Search,
  UserPlus,
  Wallet,
} from 'lucide-react';
import {loadSampleStoreData} from '../../db/demoData';
import {offlineDb, type BusinessRecord, type CustomerRecord} from '../../db/offlineDb';
import {formatINR, type Language} from '../../i18n';
import {buildWhatsAppKhataReminderLink} from '../../lib/invoiceGenerator';
import {AddCustomerModal} from '../khata/AddCustomerModal';
import {SettleKhataModal} from '../khata/SettleKhataModal';

interface KhataViewProps {
  language: Language;
  actorName: string;
  activeBusiness: BusinessRecord | null;
}

type KhataFilter = 'all' | 'pending' | 'settled';

interface LedgerRow {
  id: string;
  kind: 'credit_bill' | 'repayment';
  title: string;
  subtitle: string;
  amount: number;
  created_at: string;
}

export const KhataView: React.FC<KhataViewProps> = ({
  language,
  actorName,
  activeBusiness,
}) => {
  const isHi = language === 'hi';
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<KhataFilter>('all');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<CustomerRecord | null>(null);
  const [settleModalOpen, setSettleModalOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [loadingSample, setLoadingSample] = useState(false);

  const data = useLiveQuery(async () => {
    const [customers, sales, payments] = await Promise.all([
      offlineDb.customers.orderBy('khata_balance').reverse().toArray(),
      offlineDb.sales.orderBy('created_at').reverse().toArray(),
      offlineDb.payments
        .where('party_type')
        .equals('customer')
        .reverse()
        .sortBy('created_at'),
    ]);
    return {customers, sales, payments};
  }, []);

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (data?.customers ?? []).filter((c) => {
      if (filter === 'pending' && c.khata_balance <= 0) return false;
      if (filter === 'settled' && c.khata_balance > 0) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.includes(q) ||
        (c.address?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [data?.customers, searchQuery, filter]);

  const activeCustomer: CustomerRecord | null = useMemo(() => {
    if (!data?.customers || data.customers.length === 0) return null;
    if (selectedCustomerId) {
      const found = data.customers.find((c) => c.customer_id === selectedCustomerId);
      if (found) return found;
    }
    return filteredCustomers[0] ?? data.customers[0] ?? null;
  }, [data?.customers, filteredCustomers, selectedCustomerId]);

  const activeLedger = useMemo((): LedgerRow[] => {
    if (!activeCustomer || !data) return [];
    const rows: LedgerRow[] = [];

    for (const sale of data.sales) {
      if (sale.customer_id !== activeCustomer.customer_id) continue;
      let creditAmount = 0;
      if (sale.payment_mode === 'khata') {
        creditAmount = sale.total_amount;
      } else if (sale.payment_mode === 'split' && sale.payment_splits) {
        creditAmount = sale.payment_splits
          .filter((s) => s.mode === 'khata')
          .reduce((sum, s) => sum + s.amount, 0);
      }

      if (creditAmount > 0) {
        rows.push({
          id: `sale-${sale.sale_id}`,
          kind: 'credit_bill',
          title: `Credit Bill · ${sale.invoice_number}`,
          subtitle:
            sale.payment_mode === 'split'
              ? `Split bill (Total ${formatINR(sale.total_amount)})`
              : `Posted to Khata (Udhaar)`,
          amount: creditAmount,
          created_at: sale.created_at,
        });
      }
    }

    for (const pay of data.payments) {
      if (pay.party_id !== activeCustomer.customer_id || pay.direction !== 'in') continue;
      // Only show repayments / settlements (not walk-in instant POS cash sales unless settlement or linked)
      const isPosInstant = pay.notes?.startsWith('POS Sale ');
      if (isPosInstant) continue;
      rows.push({
        id: `pay-${pay.payment_id}`,
        kind: 'repayment',
        title: `Payment Received (${pay.mode.toUpperCase()})`,
        subtitle: [pay.notes, pay.reference ? `Ref ${pay.reference}` : ''].filter(Boolean).join(' · '),
        amount: pay.amount,
        created_at: pay.created_at,
      });
    }

    return rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
  }, [activeCustomer, data]);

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

  const totalPendingUdhaar = data.customers.reduce((sum, c) => sum + c.khata_balance, 0);
  const pendingCustomerCount = data.customers.filter((c) => c.khata_balance > 0).length;
  const totalSettlementsCollected = data.payments
    .filter((p) => p.direction === 'in' && !p.notes?.startsWith('POS Sale '))
    .reduce((sum, p) => sum + p.amount, 0);

  const storeName = activeBusiness?.name || 'StockSmart Store';
  const shopUpi = activeBusiness?.upi_id;

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#0F172A]">
            {isHi ? 'ग्राहक खाता (उधार बही)' : 'Customer Khata (Udhaar Ledger)'}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {isHi
              ? 'ग्राहकों का बकाया उधार, आंशिक/पूर्ण वसूली और 1-क्लिक WhatsApp रिमाइंडर।'
              : 'Track pending customer dues, record partial or full settlements, and send 1-click WhatsApp reminders.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingCustomer(null);
            setAddModalOpen(true);
          }}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1D4ED8] whitespace-nowrap"
        >
          <UserPlus className="h-4 w-4" />
          <span>{isHi ? 'नया ग्राहक जोड़ें' : 'Add Customer'}</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-xs text-slate-500">{isHi ? 'कुल बकाया उधार' : 'Total Pending Udhaar'}</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#F59E0B] tabular-nums">
            {formatINR(totalPendingUdhaar)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-xs text-slate-500">{isHi ? 'बकाया ग्राहक' : 'Customers with Dues'}</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#0F172A] tabular-nums">
            {pendingCustomerCount}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-xs text-slate-500">{isHi ? 'खाता वसूली' : 'Khata Settlements'}</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#10B981] tabular-nums">
            {formatINR(totalSettlementsCollected)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-xs text-slate-500">{isHi ? 'कुल ग्राहक' : 'Total Customers'}</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#0F172A] tabular-nums">
            {data.customers.length}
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

      {/* Empty State */}
      {data.customers.length === 0 ? (
        <section className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-[#2563EB]">
            <BookOpenText className="h-6 w-6" />
          </div>
          <h3 className="mt-4 font-display text-lg font-bold text-[#0F172A]">
            {isHi ? 'अभी कोई खाता ग्राहक नहीं है' : 'No Khata Customers Yet'}
          </h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
            {isHi
              ? 'पहला ग्राहक जोड़ें या सैंपल स्टोर डेटा लोड करके उधार बही और WhatsApp रिमाइंडर देखें।'
              : 'Add your first customer or load Sample Store Data to explore Khata balances, settlements, and WhatsApp reminders.'}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setEditingCustomer(null);
                setAddModalOpen(true);
              }}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1D4ED8]"
            >
              <UserPlus className="h-4 w-4" />
              {isHi ? 'पहला ग्राहक जोड़ें' : 'Add First Customer'}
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
              {loadingSample
                ? isHi
                  ? 'लोड हो रहा है…'
                  : 'Loading…'
                : isHi
                  ? 'सैंपल डेटा लोड करें'
                  : 'Load Sample Store Data'}
            </button>
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Left: Searchable Customer List */}
          <section className="rounded-2xl border border-slate-200 bg-white lg:col-span-5">
            <div className="space-y-3 border-b border-slate-100 p-4">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={isHi ? 'नाम या मोबाइल नंबर से खोजें…' : 'Search customer name or mobile…'}
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pr-3 pl-9 text-sm text-[#0F172A] focus:border-[#2563EB] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
                {(
                  [
                    {id: 'all' as const, label: isHi ? 'सभी' : 'All'},
                    {id: 'pending' as const, label: isHi ? 'बकाया' : 'Pending'},
                    {id: 'settled' as const, label: isHi ? 'चुक्ता' : 'Settled'},
                  ]
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`min-h-[34px] rounded-lg px-2 py-1 text-xs font-semibold transition-colors ${
                      filter === tab.id ? 'bg-white text-[#0F172A] shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredCustomers.length === 0 ? (
              <div className="px-4 py-10 text-center text-xs text-slate-500">
                {isHi ? 'कोई ग्राहक नहीं मिला।' : 'No matching customers found.'}
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {filteredCustomers.map((customer) => {
                  const isSelected = activeCustomer?.customer_id === customer.customer_id;
                  return (
                    <li key={customer.customer_id}>
                      <button
                        type="button"
                        onClick={() => setSelectedCustomerId(customer.customer_id)}
                        className={`flex min-h-[68px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors ${
                          isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-[#0F172A]">
                            {customer.name}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 font-mono text-xs text-slate-500">
                            <Phone className="h-3 w-3 shrink-0" />
                            <span>+91 {customer.phone}</span>
                          </div>
                        </div>

                        <div className="shrink-0 text-right">
                          <div
                            className={`font-mono text-sm font-bold tabular-nums ${
                              customer.khata_balance > 0 ? 'text-[#F59E0B]' : 'text-[#10B981]'
                            }`}
                          >
                            {formatINR(customer.khata_balance)}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {customer.khata_balance > 0
                              ? isHi
                                ? 'बकाया'
                                : 'Pending'
                              : isHi
                                ? 'चुक्ता'
                                : 'Settled'}
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Right: Customer Detail, Settlement & Transaction Ledger */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-7">
            {activeCustomer ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-display text-lg font-bold text-[#0F172A]">
                        {activeCustomer.name}
                      </h3>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCustomer(activeCustomer);
                          setAddModalOpen(true);
                        }}
                        aria-label="Edit customer"
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#0F172A]"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                      <span className="font-mono">+91 {activeCustomer.phone}</span>
                      {activeCustomer.address && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{activeCustomer.address}</span>
                        </>
                      )}
                      {activeCustomer.credit_limit ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Limit {formatINR(activeCustomer.credit_limit)}</span>
                        </>
                      ) : null}
                    </div>
                  </div>

                  <div className="text-left sm:text-right">
                    <div className="text-xs text-slate-500">
                      {isHi ? 'वर्तमान उधार बकाया' : 'Current Udhaar Balance'}
                    </div>
                    <div
                      className={`font-mono text-2xl font-bold tabular-nums ${
                        activeCustomer.khata_balance > 0 ? 'text-[#F59E0B]' : 'text-[#10B981]'
                      }`}
                    >
                      {formatINR(activeCustomer.khata_balance)}
                    </div>
                  </div>
                </div>

                {/* Settlement + 1-Click WhatsApp Reminder Actions */}
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={activeCustomer.khata_balance <= 0}
                    onClick={() => setSettleModalOpen(true)}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#10B981] px-4 py-2 text-xs font-bold text-white hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
                  >
                    <Wallet className="h-4 w-4" />
                    <span>
                      {isHi ? 'आंशिक / पूर्ण जमा लें' : 'Settle Partial / Full'}
                    </span>
                  </button>

                  {activeCustomer.khata_balance > 0 && (
                    <a
                      href={buildWhatsAppKhataReminderLink({
                        phone: activeCustomer.phone,
                        customerName: activeCustomer.name,
                        pendingBalance: activeCustomer.khata_balance,
                        businessName: storeName,
                        upiId: shopUpi,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-100 whitespace-nowrap"
                    >
                      <MessageCircle className="h-4 w-4 text-[#10B981]" />
                      <span>
                        {isHi ? 'WhatsApp पेमेंट रिमाइंडर' : '1-Click WhatsApp Reminder'}
                      </span>
                    </a>
                  )}
                </div>

                {/* Transaction Ledger */}
                <div>
                  <h4 className="font-display text-sm font-bold text-[#0F172A]">
                    {isHi ? 'लेन-देन खाता बही (उधार बिल और जमा)' : 'Transaction Ledger (Credit Bills & Repayments)'}
                  </h4>

                  {activeLedger.length === 0 ? (
                    <div className="mt-3 rounded-xl bg-slate-50 px-4 py-8 text-center text-xs text-slate-500">
                      {isHi
                        ? 'इस ग्राहक के लिए अभी कोई क्रेडिट बिल या जमा दर्ज नहीं है।'
                        : 'No credit bills or repayments recorded yet for this customer.'}
                    </div>
                  ) : (
                    <ul className="mt-3 divide-y divide-slate-100">
                      {activeLedger.map((row) => (
                        <li
                          key={row.id}
                          className="flex items-start justify-between gap-3 py-3"
                        >
                          <div className="flex items-start gap-2.5">
                            <div
                              className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                                row.kind === 'credit_bill'
                                  ? 'bg-amber-50 text-[#F59E0B]'
                                  : 'bg-emerald-50 text-[#10B981]'
                              }`}
                            >
                              {row.kind === 'credit_bill' ? (
                                <ArrowUpRight className="h-4 w-4" />
                              ) : (
                                <ArrowDownLeft className="h-4 w-4" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-[#0F172A]">
                                {row.title}
                              </div>
                              <div className="mt-0.5 text-xs text-slate-500">
                                {row.subtitle} · {new Date(row.created_at).toLocaleString()}
                              </div>
                            </div>
                          </div>

                          <div
                            className={`font-mono text-sm font-bold tabular-nums whitespace-nowrap ${
                              row.kind === 'credit_bill' ? 'text-[#F59E0B]' : 'text-[#10B981]'
                            }`}
                          >
                            {row.kind === 'credit_bill' ? '+' : '-'}
                            {formatINR(row.amount)}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            ) : null}
          </section>
        </div>
      )}

      <AddCustomerModal
        open={addModalOpen}
        onClose={() => {
          setAddModalOpen(false);
          setEditingCustomer(null);
        }}
        editingCustomer={editingCustomer}
        language={language}
        actorName={actorName}
        onSaved={(saved) => {
          setSelectedCustomerId(saved.customer_id);
          showToast(
            isHi ? `${saved.name} खाता में सेव हुए` : `Saved customer ${saved.name}`,
          );
        }}
      />

      <SettleKhataModal
        open={settleModalOpen}
        onClose={() => setSettleModalOpen(false)}
        customer={activeCustomer}
        business={activeBusiness}
        language={language}
        actorName={actorName}
        onSettled={(amt, rem) =>
          showToast(
            isHi
              ? `${formatINR(amt)} जमा दर्ज · शेष बकाया ${formatINR(rem)}`
              : `Recorded ${formatINR(amt)} settlement · Remaining Udhaar ${formatINR(rem)}`,
          )
        }
      />
    </div>
  );
};
