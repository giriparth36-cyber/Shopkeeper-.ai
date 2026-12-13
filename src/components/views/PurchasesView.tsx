import React, {useMemo, useState} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {
  ChevronDown,
  ChevronUp,
  FileScan,
  History,
  PlusSquare,
  Search,
  Truck,
} from 'lucide-react';
import {offlineDb} from '../../db/offlineDb';
import {formatINR, type Language} from '../../i18n';
import {AiBillScannerPanel} from '../purchases/AiBillScannerPanel';
import {ManualPurchaseForm} from '../purchases/ManualPurchaseForm';

interface PurchasesViewProps {
  language: Language;
  actorName: string;
  activeBusinessId: string;
  onOpenSuppliersTab?: () => void;
}

type PurchasesSubTab = 'ai_scanner' | 'manual' | 'history';

export const PurchasesView: React.FC<PurchasesViewProps> = ({
  language,
  actorName,
  activeBusinessId,
  onOpenSuppliersTab,
}) => {
  const isHi = language === 'hi';
  const [activeSubTab, setActiveSubTab] = useState<PurchasesSubTab>('ai_scanner');
  const [historySearch, setHistorySearch] = useState('');
  const [expandedPurchaseId, setExpandedPurchaseId] = useState<string | null>(null);

  const liveData = useLiveQuery(async () => {
    const [products, suppliers, purchases, pendingOcr] = await Promise.all([
      offlineDb.products.orderBy('name').toArray(),
      offlineDb.suppliers.orderBy('name').toArray(),
      offlineDb.purchases.orderBy('created_at').reverse().toArray(),
      offlineDb.pending_ocr_bills.toArray(),
    ]);
    return {products, suppliers, purchases, pendingOcr};
  }, []);

  const filteredPurchases = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return (liveData?.purchases ?? []).filter((p) => {
      if (!q) return true;
      return (
        p.invoice_number.toLowerCase().includes(q) ||
        p.supplier_name.toLowerCase().includes(q) ||
        p.payment_status.toLowerCase().includes(q)
      );
    });
  }, [liveData?.purchases, historySearch]);

  if (liveData === undefined) {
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

  const totalPurchaseAmount = liveData.purchases.reduce((sum, p) => sum + p.total_amount, 0);
  const unpaidCount = liveData.purchases.filter((p) => p.payment_status !== 'paid').length;
  const queuedOcrCount = liveData.pendingOcr.filter(
    (b) => b.status === 'queued' || b.status === 'review_needed',
  ).length;
  const totalPayables = liveData.suppliers.reduce((sum, s) => sum + s.balance_payable, 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#0F172A]">
            {isHi ? 'खरीद प्रबंधन और AI पेपर बिल स्कैनर' : 'Purchases & AI Paper Bill Scanner'}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {isHi
              ? 'फोटो से सीधे स्टॉक अपडेट करें, मैन्युअल सप्लायर बिल दर्ज करें और खरीद इतिहास देखें।'
              : 'Convert supplier paper bills into stock via AI OCR, log manual purchases with batch & expiry, and track payables.'}
          </p>
        </div>

        {onOpenSuppliersTab && (
          <button
            type="button"
            onClick={onOpenSuppliersTab}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-50 whitespace-nowrap"
          >
            <Truck className="h-4 w-4 text-[#2563EB]" />
            <span>{isHi ? 'सप्लायर खाता खोलें' : 'Manage Suppliers'}</span>
          </button>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-xs text-slate-500">{isHi ? 'कुल खरीद' : 'Total Purchases'}</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#0F172A] tabular-nums">
            {formatINR(totalPurchaseAmount)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-xs text-slate-500">{isHi ? 'बकाया खरीद बिल' : 'Unpaid / Partial Bills'}</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#F59E0B] tabular-nums">
            {unpaidCount}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-xs text-slate-500">{isHi ? 'पेंडिंग AI OCR बिल' : 'Pending AI OCR Bills'}</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#2563EB] tabular-nums">
            {queuedOcrCount}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-xs text-slate-500">{isHi ? 'सप्लायर देय बकाया' : 'Suppliers Payable'}</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#0F172A] tabular-nums">
            {formatINR(totalPayables)}
          </div>
        </div>
      </div>

      {/* Sub-tab Switcher */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveSubTab('ai_scanner')}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
            activeSubTab === 'ai_scanner'
              ? 'bg-[#2563EB] text-white'
              : 'border border-slate-200 bg-white text-[#0F172A] hover:bg-slate-50'
          }`}
        >
          <FileScan className="h-4 w-4" />
          <span>{isHi ? 'AI पेपर बिल स्कैनर' : 'AI Paper Bill Scanner'}</span>
          {queuedOcrCount > 0 && (
            <span
              className={`font-mono text-[11px] ${
                activeSubTab === 'ai_scanner' ? 'text-blue-100' : 'text-[#F59E0B]'
              }`}
            >
              ({queuedOcrCount})
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('manual')}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
            activeSubTab === 'manual'
              ? 'bg-[#2563EB] text-white'
              : 'border border-slate-200 bg-white text-[#0F172A] hover:bg-slate-50'
          }`}
        >
          <PlusSquare className="h-4 w-4" />
          <span>{isHi ? 'मैन्युअल खरीद एंट्री' : 'Manual Purchase Entry'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('history')}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
            activeSubTab === 'history'
              ? 'bg-[#2563EB] text-white'
              : 'border border-slate-200 bg-white text-[#0F172A] hover:bg-slate-50'
          }`}
        >
          <History className="h-4 w-4" />
          <span>
            {isHi ? 'खरीद इतिहास' : 'Purchase History'} ({liveData.purchases.length})
          </span>
        </button>
      </div>

      {/* Sub-tab Body */}
      {activeSubTab === 'ai_scanner' && (
        <AiBillScannerPanel
          language={language}
          actorName={actorName}
          activeBusinessId={activeBusinessId}
        />
      )}

      {activeSubTab === 'manual' && (
        <ManualPurchaseForm
          products={liveData.products}
          suppliers={liveData.suppliers}
          language={language}
          actorName={actorName}
          activeBusinessId={activeBusinessId}
        />
      )}

      {activeSubTab === 'history' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
            <h3 className="font-display text-base font-bold text-[#0F172A]">
              {isHi ? 'सप्लायर खरीद बिल रजिस्टर' : 'Supplier Purchase Invoices'}
            </h3>
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder={isHi ? 'इनवॉइस या सप्लायर खोजें…' : 'Search invoice or supplier…'}
                className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50/70 py-1.5 pr-3 pl-9 text-xs text-[#0F172A] focus:border-[#2563EB] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {filteredPurchases.length === 0 ? (
            <p className="rounded-xl bg-slate-50 px-4 py-8 text-center text-xs text-slate-500">
              {isHi
                ? 'कोई खरीद बिल नहीं मिला। नया बिल स्कैन करें या मैन्युअल दर्ज करें।'
                : 'No purchase invoices match your filter.'}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {filteredPurchases.map((pur) => {
                const isExpanded = expandedPurchaseId === pur.purchase_id;
                const statusColor =
                  pur.payment_status === 'paid'
                    ? 'text-[#10B981]'
                    : pur.payment_status === 'partial'
                      ? 'text-[#F59E0B]'
                      : 'text-red-600';

                return (
                  <li key={pur.purchase_id} className="py-3">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedPurchaseId(isExpanded ? null : pur.purchase_id)
                      }
                      className="flex w-full items-center justify-between gap-3 text-left"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2">
                          <span className="font-mono text-sm font-bold text-[#0F172A]">
                            {pur.invoice_number}
                          </span>
                          <span className="text-sm font-medium text-slate-700">
                            {pur.supplier_name}
                          </span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                          <span className="font-mono">{pur.invoice_date}</span>
                          <span aria-hidden="true">·</span>
                          <span className={`font-semibold uppercase ${statusColor}`}>
                            {pur.payment_status}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{pur.source === 'ai_ocr' ? 'AI Paper Bill OCR' : 'Manual Entry'}</span>
                          {pur.items && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono">{pur.items.length} items</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <div className="font-mono text-sm font-bold text-[#0F172A] tabular-nums">
                            {formatINR(pur.total_amount)}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                            GST {formatINR(pur.gst_amount)}
                          </div>
                        </div>
                        {isExpanded ? (
                          <ChevronUp className="h-4 w-4 text-slate-400" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-slate-400" />
                        )}
                      </div>
                    </button>

                    {isExpanded && pur.items && pur.items.length > 0 && (
                      <div className="mt-3 overflow-x-auto rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                        <table className="w-full min-w-[540px] text-left text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                              <th className="pb-1.5 font-semibold">Item</th>
                              <th className="pb-1.5 font-semibold">Qty</th>
                              <th className="pb-1.5 font-semibold">Buy Rate</th>
                              <th className="pb-1.5 font-semibold">GST</th>
                              <th className="pb-1.5 font-semibold">Batch / Expiry</th>
                              <th className="pb-1.5 text-right font-semibold">Total</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {pur.items.map((item, idx) => (
                              <tr key={`${pur.purchase_id}-${idx}`}>
                                <td className="py-1.5 font-medium text-[#0F172A]">
                                  {item.product_name}
                                </td>
                                <td className="py-1.5 font-mono tabular-nums">{item.qty}</td>
                                <td className="py-1.5 font-mono tabular-nums">
                                  {formatINR(item.purchase_price)}
                                </td>
                                <td className="py-1.5 font-mono tabular-nums">{item.gst_rate}%</td>
                                <td className="py-1.5 font-mono text-[11px] text-slate-600">
                                  {item.batch_number || '—'}
                                  {item.expiry_date ? ` · ${item.expiry_date}` : ''}
                                </td>
                                <td className="py-1.5 text-right font-mono font-semibold text-[#0F172A] tabular-nums">
                                  {formatINR(item.line_total)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  );
};
