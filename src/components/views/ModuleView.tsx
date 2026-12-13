import React, {useState} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {
  AlertTriangle,
  Database,
  RefreshCw,
  Settings as SettingsIcon,
  ShieldCheck,
} from 'lucide-react';
import {loadSampleStoreData} from '../../db/demoData';
import {offlineDb} from '../../db/offlineDb';
import {formatINR, type TranslationDictionary} from '../../i18n';
import type {CoreTabId, ProTabId} from '../../types/navigation';

type WorkspaceTabId = CoreTabId | ProTabId;

interface ModuleViewProps {
  tab: WorkspaceTabId;
  t: TranslationDictionary;
  onOpenSettings: () => void;
}

interface MetricItem {
  label: string;
  value: string;
  tone?: 'default' | 'profit' | 'alert' | 'brand';
}

interface PreviewColumn {
  key: string;
  label: string;
  align?: 'left' | 'right';
  mono?: boolean;
}

interface PreviewRow {
  id: string;
  cells: Record<string, string>;
  tone?: 'default' | 'alert' | 'profit';
}

interface ModuleSnapshot {
  metrics: MetricItem[];
  columns: PreviewColumn[];
  rows: PreviewRow[];
  isEmpty: boolean;
}

export const ModuleView: React.FC<ModuleViewProps> = ({tab, t, onOpenSettings}) => {
  const [retryTick, setRetryTick] = useState(0);
  const [queryError, setQueryError] = useState<string | null>(null);
  const [loadingSample, setLoadingSample] = useState(false);

  const snapshot = useLiveQuery(async (): Promise<ModuleSnapshot | null> => {
    try {
      setQueryError(null);
      const copy = t.modules;

      switch (tab) {
        case 'pos': {
          const sales = await offlineDb.sales.orderBy('created_at').reverse().toArray();
          const totalSales = sales.reduce((sum, s) => sum + s.total_amount, 0);
          const avgBill = sales.length > 0 ? Math.round(totalSales / sales.length) : 0;
          return {
            isEmpty: sales.length === 0,
            metrics: [
              {label: copy.pos.metricSales, value: formatINR(totalSales), tone: 'brand'},
              {label: copy.pos.metricBills, value: String(sales.length)},
              {label: copy.pos.metricAvg, value: formatINR(avgBill)},
            ],
            columns: [
              {key: 'invoice', label: 'Invoice', mono: true},
              {key: 'customer', label: 'Customer'},
              {key: 'mode', label: 'Mode'},
              {key: 'total', label: 'Amount', align: 'right', mono: true},
            ],
            rows: sales.map((s) => ({
              id: s.sale_id,
              cells: {
                invoice: s.invoice_number,
                customer: s.customer_name ?? 'Walk-in',
                mode: s.payment_mode.toUpperCase(),
                total: formatINR(s.total_amount),
              },
            })),
          };
        }

        case 'scan': {
          const ocrBills = await offlineDb.pending_ocr_bills
            .orderBy('captured_at')
            .reverse()
            .toArray();
          const totalItems = ocrBills.reduce((sum, b) => sum + b.extracted_items_count, 0);
          const estTotal = ocrBills.reduce((sum, b) => sum + b.estimated_total, 0);
          return {
            isEmpty: ocrBills.length === 0,
            metrics: [
              {label: copy.scan.metricPending, value: String(ocrBills.length), tone: 'alert'},
              {label: copy.scan.metricItems, value: String(totalItems)},
              {label: copy.scan.metricValue, value: formatINR(estTotal)},
            ],
            columns: [
              {key: 'invoice', label: 'Supplier Bill', mono: true},
              {key: 'supplier', label: 'Supplier'},
              {key: 'items', label: 'Items', align: 'right', mono: true},
              {key: 'total', label: 'Est. Total', align: 'right', mono: true},
            ],
            rows: ocrBills.map((b) => ({
              id: b.ocr_id,
              cells: {
                invoice: b.invoice_number ?? b.ocr_id,
                supplier: b.supplier_name ?? 'Unassigned',
                items: String(b.extracted_items_count),
                total: formatINR(b.estimated_total),
              },
              tone: b.status === 'review_needed' ? 'alert' : 'default',
            })),
          };
        }

        case 'stock': {
          const products = await offlineDb.products.toArray();
          const lowCount = products.filter((p) => p.stock_qty <= p.min_stock_alert).length;
          const costValue = products.reduce((sum, p) => sum + p.purchase_price * p.stock_qty, 0);
          return {
            isEmpty: products.length === 0,
            metrics: [
              {label: copy.stock.metricSkus, value: String(products.length), tone: 'brand'},
              {
                label: copy.stock.metricLow,
                value: String(lowCount),
                tone: lowCount > 0 ? 'alert' : 'profit',
              },
              {label: copy.stock.metricValue, value: formatINR(costValue)},
            ],
            columns: [
              {key: 'name', label: 'Item'},
              {key: 'sku', label: 'SKU', mono: true},
              {key: 'qty', label: 'Stock', align: 'right', mono: true},
              {key: 'price', label: 'Sell Price', align: 'right', mono: true},
            ],
            rows: products.map((p) => ({
              id: p.product_id,
              tone: p.stock_qty <= p.min_stock_alert ? 'alert' : 'default',
              cells: {
                name: p.name,
                sku: p.sku,
                qty: `${p.stock_qty} ${p.unit}`,
                price: formatINR(p.selling_price),
              },
            })),
          };
        }

        case 'khata': {
          const [customers, payments] = await Promise.all([
            offlineDb.customers.toArray(),
            offlineDb.payments.where('party_type').equals('customer').count(),
          ]);
          const totalDue = customers.reduce((sum, c) => sum + c.khata_balance, 0);
          return {
            isEmpty: customers.length === 0,
            metrics: [
              {
                label: copy.khata.metricReceivable,
                value: formatINR(totalDue),
                tone: totalDue > 0 ? 'alert' : 'profit',
              },
              {label: copy.khata.metricCustomers, value: String(customers.length)},
              {label: copy.khata.metricPayments, value: String(payments), tone: 'profit'},
            ],
            columns: [
              {key: 'name', label: 'Customer'},
              {key: 'phone', label: 'Mobile', mono: true},
              {key: 'balance', label: 'Udhaar Balance', align: 'right', mono: true},
            ],
            rows: customers.map((c) => ({
              id: c.customer_id,
              tone: c.khata_balance > 0 ? 'alert' : 'profit',
              cells: {
                name: c.name,
                phone: `+91 ${c.phone}`,
                balance: formatINR(c.khata_balance),
              },
            })),
          };
        }

        case 'profit': {
          const [sales, expenses] = await Promise.all([
            offlineDb.sales.toArray(),
            offlineDb.expenses.toArray(),
          ]);
          const revenue = sales.reduce((sum, s) => sum + s.total_amount, 0);
          const grossProfit = sales.reduce((sum, s) => sum + s.profit_amount, 0);
          const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);
          const netProfit = grossProfit - totalExpenses;
          return {
            isEmpty: sales.length === 0 && expenses.length === 0,
            metrics: [
              {
                label: copy.profit.metricNetProfit,
                value: formatINR(netProfit),
                tone: netProfit >= 0 ? 'profit' : 'alert',
              },
              {label: copy.profit.metricRevenue, value: formatINR(revenue), tone: 'brand'},
              {label: copy.profit.metricExpenses, value: formatINR(totalExpenses)},
            ],
            columns: [
              {key: 'invoice', label: 'Invoice', mono: true},
              {key: 'revenue', label: 'Sale', align: 'right', mono: true},
              {key: 'cost', label: 'Cost', align: 'right', mono: true},
              {key: 'margin', label: 'Gross Profit', align: 'right', mono: true},
            ],
            rows: sales.map((s) => ({
              id: s.sale_id,
              tone: 'profit',
              cells: {
                invoice: s.invoice_number,
                revenue: formatINR(s.total_amount),
                cost: formatINR(s.cost_amount),
                margin: `+${formatINR(s.profit_amount)}`,
              },
            })),
          };
        }

        case 'batches': {
          const batches = await offlineDb.product_batches.orderBy('expiry_date').toArray();
          const todayMs = Date.now();
          const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
          const expiringSoon = batches.filter(
            (b) => new Date(b.expiry_date).getTime() - todayMs <= thirtyDaysMs,
          ).length;
          const totalUnits = batches.reduce((sum, b) => sum + b.qty_available, 0);
          return {
            isEmpty: batches.length === 0,
            metrics: [
              {label: copy.batches.metricBatches, value: String(batches.length)},
              {
                label: copy.batches.metricExpiring,
                value: String(expiringSoon),
                tone: expiringSoon > 0 ? 'alert' : 'profit',
              },
              {label: copy.batches.metricUnits, value: String(totalUnits)},
            ],
            columns: [
              {key: 'product', label: 'Product'},
              {key: 'batch', label: 'Batch No.', mono: true},
              {key: 'expiry', label: 'Expiry Date', mono: true},
              {key: 'qty', label: 'Qty', align: 'right', mono: true},
            ],
            rows: batches.map((b) => {
              const isNear = new Date(b.expiry_date).getTime() - todayMs <= thirtyDaysMs;
              return {
                id: b.batch_id,
                tone: isNear ? 'alert' : 'default',
                cells: {
                  product: b.product_name,
                  batch: b.batch_number,
                  expiry: b.expiry_date,
                  qty: String(b.qty_available),
                },
              };
            }),
          };
        }

        case 'purchases': {
          const purchases = await offlineDb.purchases.orderBy('invoice_date').reverse().toArray();
          const total = purchases.reduce((sum, p) => sum + p.total_amount, 0);
          const gst = purchases.reduce((sum, p) => sum + p.gst_amount, 0);
          return {
            isEmpty: purchases.length === 0,
            metrics: [
              {label: copy.purchases.metricBills, value: String(purchases.length)},
              {label: copy.purchases.metricTotal, value: formatINR(total), tone: 'brand'},
              {label: copy.purchases.metricGst, value: formatINR(gst)},
            ],
            columns: [
              {key: 'invoice', label: 'Invoice', mono: true},
              {key: 'supplier', label: 'Supplier'},
              {key: 'status', label: 'Status'},
              {key: 'total', label: 'Total', align: 'right', mono: true},
            ],
            rows: purchases.map((p) => ({
              id: p.purchase_id,
              tone: p.payment_status === 'paid' ? 'profit' : 'alert',
              cells: {
                invoice: p.invoice_number,
                supplier: p.supplier_name,
                status: p.payment_status.toUpperCase(),
                total: formatINR(p.total_amount),
              },
            })),
          };
        }

        case 'suppliers': {
          const [suppliers, payouts] = await Promise.all([
            offlineDb.suppliers.toArray(),
            offlineDb.payments.where('party_type').equals('supplier').count(),
          ]);
          const payable = suppliers.reduce((sum, s) => sum + s.balance_payable, 0);
          return {
            isEmpty: suppliers.length === 0,
            metrics: [
              {label: copy.suppliers.metricSuppliers, value: String(suppliers.length)},
              {
                label: copy.suppliers.metricPayable,
                value: formatINR(payable),
                tone: payable > 0 ? 'alert' : 'profit',
              },
              {label: copy.suppliers.metricPayments, value: String(payouts)},
            ],
            columns: [
              {key: 'name', label: 'Supplier'},
              {key: 'gstin', label: 'GSTIN', mono: true},
              {key: 'payable', label: 'Payable', align: 'right', mono: true},
            ],
            rows: suppliers.map((s) => ({
              id: s.supplier_id,
              tone: s.balance_payable > 0 ? 'alert' : 'default',
              cells: {
                name: s.name,
                gstin: s.gstin ?? '—',
                payable: formatINR(s.balance_payable),
              },
            })),
          };
        }

        case 'expenses': {
          const expenses = await offlineDb.expenses.orderBy('expense_date').reverse().toArray();
          const total = expenses.reduce((sum, e) => sum + e.amount, 0);
          const primaryMode = expenses[0]?.payment_mode.toUpperCase() ?? '—';
          return {
            isEmpty: expenses.length === 0,
            metrics: [
              {label: copy.expenses.metricCount, value: String(expenses.length)},
              {label: copy.expenses.metricTotal, value: formatINR(total), tone: 'alert'},
              {label: copy.expenses.metricMode, value: primaryMode},
            ],
            columns: [
              {key: 'category', label: 'Category'},
              {key: 'desc', label: 'Description'},
              {key: 'date', label: 'Date', mono: true},
              {key: 'amount', label: 'Amount', align: 'right', mono: true},
            ],
            rows: expenses.map((e) => ({
              id: e.expense_id,
              cells: {
                category: e.category,
                desc: e.description,
                date: e.expense_date,
                amount: formatINR(e.amount),
              },
            })),
          };
        }

        case 'gst': {
          const [sales, purchases] = await Promise.all([
            offlineDb.sales.toArray(),
            offlineDb.purchases.toArray(),
          ]);
          const outputGst = sales.reduce((sum, s) => sum + s.gst_amount, 0);
          const inputGst = purchases.reduce((sum, p) => sum + p.gst_amount, 0);
          const netGst = outputGst - inputGst;
          return {
            isEmpty: sales.length === 0 && purchases.length === 0,
            metrics: [
              {label: copy.gst.metricOutputGst, value: formatINR(outputGst), tone: 'brand'},
              {label: copy.gst.metricInputGst, value: formatINR(inputGst), tone: 'profit'},
              {
                label: copy.gst.metricNetGst,
                value: `${netGst >= 0 ? '' : '-'}${formatINR(Math.abs(netGst))}`,
                tone: netGst > 0 ? 'alert' : 'profit',
              },
            ],
            columns: [
              {key: 'type', label: 'GST Bucket'},
              {key: 'docs', label: 'Invoices', align: 'right', mono: true},
              {key: 'tax', label: 'GST Amount', align: 'right', mono: true},
            ],
            rows: [
              {
                id: 'gst-output',
                cells: {
                  type: 'Output GST (POS Sales)',
                  docs: String(sales.length),
                  tax: formatINR(outputGst),
                },
              },
              {
                id: 'gst-input',
                cells: {
                  type: 'Input GST Credit (Purchases)',
                  docs: String(purchases.length),
                  tax: formatINR(inputGst),
                },
              },
            ],
          };
        }

        case 'team': {
          return {
            isEmpty: false,
            metrics: [
              {label: 'Roles Defined', value: '3', tone: 'brand'},
              {label: 'Access Model', value: 'RBAC'},
              {label: 'Local Audit', value: 'Active', tone: 'profit'},
            ],
            columns: [
              {key: 'role', label: 'Role'},
              {key: 'scope', label: 'Permissions Scope'},
            ],
            rows: [
              {
                id: 'role-owner',
                cells: {role: 'Owner', scope: copy.team.ownerRole},
              },
              {
                id: 'role-manager',
                cells: {role: 'Manager', scope: copy.team.managerRole},
              },
              {
                id: 'role-cashier',
                cells: {role: 'Cashier', scope: copy.team.cashierRole},
              },
            ],
          };
        }

        case 'audit': {
          const logs = await offlineDb.audit_logs.orderBy('created_at').reverse().limit(25).toArray();
          const actors = new Set(logs.map((l) => l.actor_name)).size;
          return {
            isEmpty: logs.length === 0,
            metrics: [
              {label: copy.audit.metricLogs, value: String(logs.length), tone: 'brand'},
              {label: copy.audit.metricActors, value: String(actors)},
              {label: copy.audit.metricLatest, value: logs[0]?.action ?? '—'},
            ],
            columns: [
              {key: 'actor', label: 'Staff / Role'},
              {key: 'summary', label: 'Activity'},
              {key: 'time', label: 'Time', align: 'right', mono: true},
            ],
            rows: logs.map((l) => ({
              id: l.log_id,
              cells: {
                actor: `${l.actor_name} (${l.actor_role})`,
                summary: l.summary,
                time: new Date(l.created_at).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                }),
              },
            })),
          };
        }
      }
    } catch (err) {
      setQueryError(err instanceof Error ? err.message : t.common.errorDesc);
      return null;
    }
  }, [tab, retryTick, t]);

  const moduleMeta = t.modules[tab];

  const handleLoadSample = async () => {
    setLoadingSample(true);
    try {
      await loadSampleStoreData();
    } catch (err) {
      setQueryError(err instanceof Error ? err.message : t.common.errorDesc);
    } finally {
      setLoadingSample(false);
    }
  };

  // Error State
  if (queryError) {
    return (
      <div className="rounded-2xl border border-red-200 bg-white p-6 text-center sm:p-10">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h2 className="mt-4 font-display text-lg font-bold text-[#0F172A]">
          {t.common.errorTitle}
        </h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">{queryError}</p>
        <button
          type="button"
          onClick={() => setRetryTick((n) => n + 1)}
          className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0F172A] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800"
        >
          <RefreshCw className="h-4 w-4" />
          {t.common.retry}
        </button>
      </div>
    );
  }

  // Loading State (clean geometry-matched skeletons)
  if (snapshot === undefined || snapshot === null) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label={t.common.loadingTitle}>
        <div>
          <div className="h-7 w-44 animate-pulse rounded-lg bg-slate-200" />
          <div className="mt-2 h-4 w-80 max-w-full animate-pulse rounded-md bg-slate-100" />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white p-5" />
          ))}
        </div>
        <div className="h-56 animate-pulse rounded-2xl border border-slate-200 bg-white p-5" />
      </div>
    );
  }

  // Empty State
  if (snapshot.isEmpty) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#0F172A]">
            {moduleMeta.title}
          </h2>
          <p className="mt-1 text-sm text-slate-600">{moduleMeta.subtitle}</p>
        </div>

        <section className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center sm:px-10">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-[#2563EB]">
            <Database className="h-6 w-6" />
          </div>
          <h3 className="mt-4 font-display text-lg font-bold text-[#0F172A]">
            {t.common.emptyTitle}
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-slate-600">
            {moduleMeta.emptyDesc}
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              disabled={loadingSample}
              onClick={() => void handleLoadSample()}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50 whitespace-nowrap"
            >
              <Database className="h-4 w-4 shrink-0" />
              {loadingSample ? t.settings.loadingSampleBtn : t.common.loadSampleBtn}
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-[#0F172A] transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <SettingsIcon className="h-4 w-4 shrink-0 text-slate-500" />
              {t.common.openSettingsBtn}
            </button>
          </div>
        </section>
      </div>
    );
  }

  // Populated Stage 1 Local-First Preview State
  const toneText = (tone?: MetricItem['tone']): string => {
    switch (tone) {
      case 'profit':
        return 'text-[#10B981]';
      case 'alert':
        return 'text-[#F59E0B]';
      case 'brand':
        return 'text-[#2563EB]';
      default:
        return 'text-[#0F172A]';
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#0F172A]">
            {moduleMeta.title}
          </h2>
          <p className="mt-1 text-sm text-slate-600">{moduleMeta.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
        >
          <SettingsIcon className="h-3.5 w-3.5 text-slate-500" />
          {t.common.openSettingsBtn}
        </button>
      </div>

      {/* Top Metrics Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {snapshot.metrics.map((metric) => (
          <div
            key={metric.label}
            className="rounded-2xl border border-slate-200 bg-white px-5 py-4"
          >
            <div className="text-xs font-medium text-slate-500">{metric.label}</div>
            <div
              className={`mt-1.5 font-mono text-2xl font-bold tracking-tight tabular-nums ${toneText(metric.tone)}`}
            >
              {metric.value}
            </div>
          </div>
        ))}
      </div>

      {/* Live Local-First Records Table */}
      <section className="rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <ShieldCheck className="h-4 w-4 text-[#10B981]" />
            <span>{t.common.stage1Note}</span>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            {snapshot.rows.length} {t.common.recordsCount}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                {snapshot.columns.map((col) => (
                  <th
                    key={col.key}
                    className={`px-5 py-3 whitespace-nowrap ${
                      col.align === 'right' ? 'text-right' : 'text-left'
                    }`}
                  >
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {snapshot.rows.map((row) => (
                <tr key={row.id} className="transition-colors hover:bg-slate-50/70">
                  {snapshot.columns.map((col, idx) => {
                    const isLast = idx === snapshot.columns.length - 1;
                    const valueColor =
                      isLast && row.tone === 'alert'
                        ? 'font-semibold text-[#F59E0B]'
                        : isLast && row.tone === 'profit'
                          ? 'font-semibold text-[#10B981]'
                          : 'text-[#0F172A]';
                    return (
                      <td
                        key={col.key}
                        className={`px-5 py-3.5 ${
                          col.align === 'right' ? 'text-right' : 'text-left'
                        } ${col.mono ? 'font-mono text-xs tabular-nums' : 'text-sm'} ${valueColor}`}
                      >
                        {row.cells[col.key]}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
