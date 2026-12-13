import React, {useMemo, useState} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  Database,
  Play,
  ShieldAlert,
} from 'lucide-react';
import {loadSampleStoreData} from '../../db/demoData';
import {offlineDb} from '../../db/offlineDb';
import {formatINR, type Language} from '../../i18n';
import {
  daysUntilExpiry,
  deductStockFEFO,
  getBatchExpiryBucket,
  type ExpiryBucket,
  type FefoDeductionResult,
} from '../../lib/inventoryEngine';
import {AddBatchModal} from '../inventory/AddBatchModal';

interface BatchesViewProps {
  language: Language;
  actorName: string;
}

type BucketFilter = 'all' | ExpiryBucket;

export const BatchesView: React.FC<BatchesViewProps> = ({language, actorName}) => {
  const isHi = language === 'hi';
  const [bucketFilter, setBucketFilter] = useState<BucketFilter>('all');
  const [addBatchOpen, setAddBatchOpen] = useState(false);

  // Interactive FEFO Deduction Tester / Counter Tool
  const [fefoProductId, setFefoProductId] = useState('');
  const [fefoQty, setFefoQty] = useState('2');
  const [fefoRunning, setFefoRunning] = useState(false);
  const [fefoResult, setFefoResult] = useState<FefoDeductionResult | null>(null);
  const [fefoError, setFefoError] = useState<string | null>(null);
  const [loadingSample, setLoadingSample] = useState(false);

  const data = useLiveQuery(async () => {
    const [batches, products] = await Promise.all([
      offlineDb.product_batches.orderBy('expiry_date').toArray(),
      offlineDb.products.orderBy('name').toArray(),
    ]);
    return {batches, products};
  }, []);

  const enrichedBatches = useMemo(() => {
    return (data?.batches ?? []).map((batch) => {
      const daysLeft = daysUntilExpiry(batch.expiry_date);
      const bucket = getBatchExpiryBucket(batch.expiry_date);
      return {batch, daysLeft, bucket};
    });
  }, [data?.batches]);

  const bucketCounts = useMemo(() => {
    const counts = {expired: 0, lte7: 0, lte15: 0, lte30: 0, safe: 0};
    for (const item of enrichedBatches) {
      if (item.batch.qty_available <= 0) continue;
      counts[item.bucket] += 1;
    }
    return counts;
  }, [enrichedBatches]);

  const filteredBatches = useMemo(() => {
    return enrichedBatches.filter((item) => {
      if (bucketFilter === 'all') return true;
      return item.bucket === bucketFilter;
    });
  }, [enrichedBatches, bucketFilter]);

  const selectedFefoProductId = fefoProductId || data?.products[0]?.product_id || '';

  const handleRunFefo = async (e: React.FormEvent) => {
    e.preventDefault();
    setFefoError(null);
    setFefoResult(null);
    if (!selectedFefoProductId) return;

    setFefoRunning(true);
    try {
      const res = await deductStockFEFO(selectedFefoProductId, Number(fefoQty), {
        actorName,
        reason: 'FEFO batch stock deduction',
      });
      setFefoResult(res);
    } catch (err) {
      setFefoError(err instanceof Error ? err.message : 'FEFO deduction failed.');
    } finally {
      setFefoRunning(false);
    }
  };

  if (data === undefined) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-56 animate-pulse rounded-lg bg-slate-200" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          ))}
        </div>
        <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#0F172A]">
            {isHi ? 'बैच, एक्सपायरी और FEFO डैशबोर्ड' : 'Batches, Expiry & FEFO Dashboard'}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {isHi
              ? 'एक्सपायर हो चुके बैच बेचने योग्य स्टॉक से अपने-आप बाहर रहते हैं; FEFO हमेशा सबसे पहले एक्सपायर होने वाला सुरक्षित बैच काटता है।'
              : 'Expired batches are automatically excluded from sellable stock. FEFO always deducts earliest non-expired batches first with exact batch COGS.'}
          </p>
        </div>

        <button
          type="button"
          disabled={data.products.length === 0}
          onClick={() => setAddBatchOpen(true)}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-45 whitespace-nowrap"
        >
          <CalendarPlus className="h-4 w-4" />
          <span>{isHi ? 'नया बैच जोड़ें' : 'Add Batch'}</span>
        </button>
      </div>

      {/* 4 Color-Coded Expiry Dashboard Bucket Cards (Interactive Filters) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {(
          [
            {
              id: 'expired' as const,
              title: isHi ? 'एक्सपायर हो चुके' : 'Already Expired',
              sub: isHi ? 'बेचने योग्य स्टॉक से बाहर' : 'Excluded from sellable stock',
              count: bucketCounts.expired,
              activeRing: 'border-red-400 bg-red-50',
              text: 'text-red-700',
            },
            {
              id: 'lte7' as const,
              title: isHi ? '≤ 7 दिन में एक्सपायर' : 'Expiring ≤ 7 Days',
              sub: isHi ? 'तुरंत बेचें / हटाएं' : 'Urgent FEFO priority',
              count: bucketCounts.lte7,
              activeRing: 'border-orange-400 bg-orange-50',
              text: 'text-orange-700',
            },
            {
              id: 'lte15' as const,
              title: isHi ? '≤ 15 दिन में एक्सपायर' : 'Expiring ≤ 15 Days',
              sub: isHi ? 'चेतावनी बैच' : 'Near-expiry warning',
              count: bucketCounts.lte15,
              activeRing: 'border-amber-400 bg-amber-50',
              text: 'text-amber-700',
            },
            {
              id: 'lte30' as const,
              title: isHi ? '≤ 30 दिन में एक्सपायर' : 'Expiring ≤ 30 Days',
              sub: isHi ? 'निगरानी में रखें' : '30-day watch window',
              count: bucketCounts.lte30,
              activeRing: 'border-blue-400 bg-blue-50',
              text: 'text-[#2563EB]',
            },
          ]
        ).map((bucket) => {
          const isSelected = bucketFilter === bucket.id;
          return (
            <button
              key={bucket.id}
              type="button"
              onClick={() => setBucketFilter(isSelected ? 'all' : bucket.id)}
              className={`rounded-2xl border p-4 text-left transition-colors ${
                isSelected ? bucket.activeRing : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="text-xs font-semibold text-slate-600">{bucket.title}</div>
              <div className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${bucket.text}`}>
                {bucket.count}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">{bucket.sub}</div>
            </button>
          );
        })}
      </div>

      {/* Empty State */}
      {data.batches.length === 0 ? (
        <section className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-[#2563EB]">
            <CalendarClock className="h-6 w-6" />
          </div>
          <h3 className="mt-4 font-display text-lg font-bold text-[#0F172A]">
            {isHi ? 'अभी कोई बैच दर्ज नहीं है' : 'No Product Batches Yet'}
          </h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
            {isHi
              ? 'बैच जोड़ें या सैंपल डेटा लोड करके एक्सपायरी बकेट और FEFO डिडक्शन देखें।'
              : 'Add a product batch or load Sample Store Data to inspect multi-bucket expiry tracking and FEFO deduction.'}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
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
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1D4ED8]"
            >
              <Database className="h-4 w-4" />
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
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Batch List Table (FEFO Ordered) */}
          <section className="rounded-2xl border border-slate-200 bg-white lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
              <div className="text-sm font-bold text-[#0F172A]">
                {bucketFilter === 'all'
                  ? isHi
                    ? 'सभी बैच (FEFO क्रम — सबसे पहले एक्सपायर)'
                    : 'All Product Batches (FEFO Order)'
                  : `Filtered: ${bucketFilter.toUpperCase()}`}
              </div>
              {bucketFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setBucketFilter('all')}
                  className="text-xs font-semibold text-[#2563EB] hover:underline"
                >
                  {isHi ? 'सभी दिखाएं' : 'Show All'}
                </button>
              )}
            </div>

            {filteredBatches.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm text-slate-500">
                {isHi ? 'इस बकेट में कोई बैच नहीं है।' : 'No batches in this expiry bucket.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                      <th className="px-4 py-3">{isHi ? 'प्रोडक्ट / बैच' : 'Product / Batch'}</th>
                      <th className="px-3 py-3">{isHi ? 'एक्सपायरी' : 'Expiry'}</th>
                      <th className="px-3 py-3 text-right">{isHi ? 'खरीद COGS' : 'Batch COGS'}</th>
                      <th className="px-4 py-3 text-right">{isHi ? 'बची मात्रा' : 'Qty Left'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredBatches.map(({batch, daysLeft, bucket}) => {
                      const statusTone =
                        bucket === 'expired'
                          ? 'text-red-700'
                          : bucket === 'lte7'
                            ? 'text-orange-700'
                            : bucket === 'lte15'
                              ? 'text-amber-700'
                              : bucket === 'lte30'
                                ? 'text-[#2563EB]'
                                : 'text-[#10B981]';

                      const statusText =
                        bucket === 'expired'
                          ? `Expired ${Math.abs(daysLeft)}d ago · Excluded`
                          : daysLeft === 0
                            ? 'Expires Today'
                            : `${daysLeft}d left`;

                      return (
                        <tr
                          key={batch.batch_id}
                          className={`hover:bg-slate-50/70 ${
                            bucket === 'expired' ? 'bg-red-50/35' : ''
                          }`}
                        >
                          <td className="px-4 py-3">
                            <div className="font-semibold text-[#0F172A]">{batch.product_name}</div>
                            <div className="mt-0.5 font-mono text-xs text-slate-500">
                              {batch.batch_number}
                              {batch.mfg_date ? ` · Mfg ${batch.mfg_date}` : ''}
                            </div>
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <div className="font-mono text-xs font-semibold text-[#0F172A] tabular-nums">
                              {batch.expiry_date}
                            </div>
                            <div className={`mt-0.5 inline-flex items-center gap-1 text-xs font-semibold ${statusTone}`}>
                              {bucket === 'expired' ? (
                                <ShieldAlert className="h-3.5 w-3.5" />
                              ) : bucket !== 'safe' ? (
                                <AlertTriangle className="h-3.5 w-3.5" />
                              ) : null}
                              <span>{statusText}</span>
                            </div>
                          </td>
                          <td className="px-3 py-3 text-right font-mono text-xs font-semibold text-[#0F172A] tabular-nums whitespace-nowrap">
                            {formatINR(batch.purchase_price)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-sm font-bold text-[#0F172A] tabular-nums whitespace-nowrap">
                            {batch.qty_available}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* FEFO Engine Live Deduction & COGS Calculator Card */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-4">
            <div className="flex items-center gap-2">
              <Play className="h-4 w-4 text-[#2563EB]" />
              <h3 className="font-display text-base font-bold text-[#0F172A]">
                {isHi ? 'FEFO स्टॉक डिडक्शन इंजन' : 'FEFO Deduction & COGS'}
              </h3>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              {isHi
                ? 'deductStockFEFO() सबसे पहले एक्सपायर होने वाले सुरक्षित बैच से मात्रा घटाता है और असली बैच COGS रिकॉर्ड करता है।'
                : 'Runs deductStockFEFO(productId, qty) — skips expired batches, deducts earliest valid batch first, and logs exact batch COGS.'}
            </p>

            <form onSubmit={(e) => void handleRunFefo(e)} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {isHi ? 'प्रोडक्ट चुनें' : 'Product'}
                </label>
                <select
                  value={selectedFefoProductId}
                  onChange={(e) => setFefoProductId(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                >
                  {data.products.map((p) => (
                    <option key={p.product_id} value={p.product_id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {isHi ? 'डिडक्ट मात्रा (Qty)' : 'Quantity to Deduct'}
                </label>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  required
                  value={fefoQty}
                  onChange={(e) => setFefoQty(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={fefoRunning || !selectedFefoProductId}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#0F172A] px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <Play className="h-4 w-4" />
                {fefoRunning
                  ? isHi
                    ? 'डिडक्ट हो रहा है…'
                    : 'Running FEFO…'
                  : isHi
                    ? 'FEFO डिडक्शन चलाएं'
                    : 'Deduct via FEFO'}
              </button>
            </form>

            {fefoError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span>{fefoError}</span>
              </div>
            )}

            {fefoResult && (
              <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-950">
                <div className="flex items-center gap-1.5 font-bold">
                  <CheckCircle2 className="h-4 w-4 text-[#10B981]" />
                  <span>
                    Deducted {fefoResult.deducted_qty} · Actual COGS ₹{fefoResult.total_cogs.toFixed(2)}
                  </span>
                </div>
                <div className="mt-1 font-mono text-[11px] text-emerald-900 tabular-nums">
                  Avg Cost: ₹{fefoResult.weighted_unit_cost.toFixed(2)} · Remaining Sellable:{' '}
                  {fefoResult.remaining_sellable_stock}
                </div>
                <ul className="mt-2 space-y-1 border-t border-emerald-200/80 pt-2">
                  {fefoResult.allocations.map((alloc, i) => (
                    <li key={i} className="font-mono text-[11px] tabular-nums">
                      {alloc.batch_number ? `${alloc.batch_number} (${alloc.expiry_date})` : 'Direct Stock'}:{' '}
                      -{alloc.qty} @ ₹{alloc.unit_cost} = ₹{alloc.total_cost.toFixed(2)}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </div>
      )}

      <AddBatchModal
        open={addBatchOpen}
        onClose={() => setAddBatchOpen(false)}
        products={data.products}
        language={language}
        actorName={actorName}
      />
    </div>
  );
};
