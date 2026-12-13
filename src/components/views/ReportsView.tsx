import React, {useMemo, useState} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  Table2,
} from 'lucide-react';
import {
  offlineDb,
  type BusinessRecord,
  type ProductBatchRecord,
  type TeamRole,
} from '../../db/offlineDb';
import {formatINR, type Language} from '../../i18n';
import {
  computeStrictProfitAnalytics,
  getSaleNetRevenue,
} from '../../lib/analyticsEngine';
import {
  computeSellableStock,
  daysUntilExpiry,
  getBatchExpiryBucket,
} from '../../lib/inventoryEngine';
import {round2} from '../../lib/posCheckoutEngine';
import {getRolePermissions} from '../../lib/rbac';
import {
  exportReportCsv,
  exportReportPdf,
  exportReportXlsx,
  type ExportColumn,
  type ExportTablePayload,
} from '../../lib/reportExporter';
import {RoleRestrictedNotice} from '../rbac/RoleRestrictedNotice';

interface ReportsViewProps {
  language: Language;
  activeRole: TeamRole;
  activeBusiness: BusinessRecord | null;
  onGoToPos?: () => void;
}

type ReportId =
  | 'sales_summary'
  | 'product_profit'
  | 'category_sales'
  | 'purchase_history'
  | 'expiry_report'
  | 'stock_valuation'
  | 'supplier_report'
  | 'gst_summary'
  | 'expense_report';

type SalesGranularity = 'daily' | 'weekly' | 'monthly';

const REPORT_TABS: Array<{id: ReportId; labelEn: string; labelHi: string}> = [
  {id: 'gst_summary', labelEn: 'GST (GSTR-1 & 3B)', labelHi: 'GST (GSTR-1 / 3B)'},
  {id: 'sales_summary', labelEn: 'Sales Summary', labelHi: 'बिक्री रिपोर्ट'},
  {id: 'product_profit', labelEn: 'Product Profit', labelHi: 'प्रोडक्ट मुनाफा'},
  {id: 'category_sales', labelEn: 'Category Sales', labelHi: 'कैटेगरी बिक्री'},
  {id: 'purchase_history', labelEn: 'Purchase History', labelHi: 'खरीद इतिहास'},
  {id: 'expiry_report', labelEn: 'Expiry Report', labelHi: 'एक्सपायरी रिपोर्ट'},
  {id: 'stock_valuation', labelEn: 'Stock Valuation', labelHi: 'स्टॉक मूल्यांकन'},
  {id: 'supplier_report', labelEn: 'Supplier Report', labelHi: 'सप्लायर रिपोर्ट'},
  {id: 'expense_report', labelEn: 'Expense Report', labelHi: 'खर्च रिपोर्ट'},
];

function getWeekKey(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  const day = d.getDay() || 7;
  d.setDate(d.getDate() - day + 1);
  return `Week of ${d.toISOString().slice(0, 10)}`;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  language,
  activeRole,
  activeBusiness,
  onGoToPos,
}) => {
  const isHi = language === 'hi';
  const perms = getRolePermissions(activeRole);

  const [reportId, setReportId] = useState<ReportId>('gst_summary');
  const [granularity, setGranularity] = useState<SalesGranularity>('daily');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [toast, setToast] = useState<string | null>(null);

  const liveData = useLiveQuery(async () => {
    const [sales, saleItems, purchases, products, batches, suppliers, payments, expenses] =
      await Promise.all([
        offlineDb.sales.toArray(),
        offlineDb.sale_items.toArray(),
        offlineDb.purchases.toArray(),
        offlineDb.products.toArray(),
        offlineDb.product_batches.toArray(),
        offlineDb.suppliers.toArray(),
        offlineDb.payments.toArray(),
        offlineDb.expenses.toArray(),
      ]);
    return {sales, saleItems, purchases, products, batches, suppliers, payments, expenses};
  }, []);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of liveData?.products ?? []) {
      if (p.category) set.add(p.category);
    }
    return Array.from(set).sort();
  }, [liveData?.products]);

  const builtReport = useMemo((): ExportTablePayload | null => {
    if (!liveData) return null;

    const bizName = activeBusiness?.name || 'StockSmart AI Store';
    const gstin = activeBusiness?.gstin;
    const inRange = (iso: string): boolean => {
      const day = iso.slice(0, 10);
      if (startDate && day < startDate) return false;
      if (endDate && day > endDate) return false;
      return true;
    };
    const dateRangeLabel =
      startDate || endDate
        ? `${startDate || 'Start'} to ${endDate || 'Today'}`
        : 'All Dates';
    const subtitle = `${dateRangeLabel}${categoryFilter !== 'ALL' ? ` · Category: ${categoryFilter}` : ''}`;

    const prodById = new Map(liveData.products.map((p) => [p.product_id, p]));
    const batchesByProd = new Map<string, ProductBatchRecord[]>();
    for (const b of liveData.batches) {
      const arr = batchesByProd.get(b.product_id) ?? [];
      arr.push(b);
      batchesByProd.set(b.product_id, arr);
    }

    const completedSales = liveData.sales.filter(
      (s) => s.status === 'completed' && inRange(s.created_at),
    );
    const completedSaleIds = new Set(completedSales.map((s) => s.sale_id));
    const filteredSaleItems = liveData.saleItems.filter((si) => {
      if (!completedSaleIds.has(si.sale_id)) return false;
      if (categoryFilter === 'ALL') return true;
      return (prodById.get(si.product_id)?.category ?? 'General') === categoryFilter;
    });

    switch (reportId) {
      case 'gst_summary': {
        // GSTR-1 Outward Supplies by GST Rate Slab + GSTR-3B Net Tax / ITC Summary
        const slabs = [0, 5, 12, 18, 28];
        const slabMap = new Map<
          number,
          {taxable: number; cgst: number; sgst: number; totalTax: number; invoiceValue: number}
        >();
        for (const r of slabs) {
          slabMap.set(r, {taxable: 0, cgst: 0, sgst: 0, totalTax: 0, invoiceValue: 0});
        }

        for (const item of filteredSaleItems) {
          const rate = item.gst_rate ?? 0;
          const taxable = round2(Math.max(0, item.qty * item.unit_price - (item.discount_amount ?? 0)));
          const tax = item.gst_amount !== undefined ? round2(item.gst_amount) : round2((taxable * rate) / 100);
          const half = round2(tax / 2);
          const bucket = slabMap.get(rate) ?? {
            taxable: 0,
            cgst: 0,
            sgst: 0,
            totalTax: 0,
            invoiceValue: 0,
          };
          bucket.taxable = round2(bucket.taxable + taxable);
          bucket.cgst = round2(bucket.cgst + half);
          bucket.sgst = round2(bucket.sgst + round2(tax - half));
          bucket.totalTax = round2(bucket.totalTax + tax);
          bucket.invoiceValue = round2(bucket.invoiceValue + taxable + tax);
          slabMap.set(rate, bucket);
        }

        const filteredPurchases = liveData.purchases.filter((p) => inRange(p.invoice_date));
        const outputGst = Array.from(slabMap.values()).reduce((s, b) => s + b.totalTax, 0);
        const totalTaxableOutward = Array.from(slabMap.values()).reduce((s, b) => s + b.taxable, 0);
        const inputGstItc = round2(filteredPurchases.reduce((s, p) => s + p.gst_amount, 0));
        const netGstPayable = round2(outputGst - inputGstItc);

        const columns: ExportColumn[] = [
          {key: 'section', label: 'GST Section / Slab'},
          {key: 'taxable', label: 'Taxable Value (₹)', align: 'right'},
          {key: 'cgst', label: 'CGST (₹)', align: 'right'},
          {key: 'sgst', label: 'SGST (₹)', align: 'right'},
          {key: 'totalTax', label: 'Total GST (₹)', align: 'right'},
          {key: 'invoiceValue', label: 'Gross Value (₹)', align: 'right'},
        ];

        const rows: Array<Record<string, string | number>> = Array.from(slabMap.entries())
          .sort(([a], [b]) => a - b)
          .map(([rate, b]) => ({
            section: `GSTR-1 Outward Supplies @ ${rate}%`,
            taxable: round2(b.taxable),
            cgst: round2(b.cgst),
            sgst: round2(b.sgst),
            totalTax: round2(b.totalTax),
            invoiceValue: round2(b.invoiceValue),
          }));

        rows.push({
          section: 'GSTR-3B 3.1(a) Total Outward Output Tax',
          taxable: round2(totalTaxableOutward),
          cgst: round2(outputGst / 2),
          sgst: round2(outputGst - round2(outputGst / 2)),
          totalTax: round2(outputGst),
          invoiceValue: round2(totalTaxableOutward + outputGst),
        });
        rows.push({
          section: 'GSTR-3B 4(A) Eligible Input Tax Credit (Purchases ITC)',
          taxable: round2(filteredPurchases.reduce((s, p) => s + p.subtotal, 0)),
          cgst: round2(inputGstItc / 2),
          sgst: round2(inputGstItc - round2(inputGstItc / 2)),
          totalTax: inputGstItc,
          invoiceValue: round2(filteredPurchases.reduce((s, p) => s + p.total_amount, 0)),
        });

        return {
          title: 'GST Summary Report (GSTR-1 & GSTR-3B)',
          subtitle,
          fileNameBase: `stocksmart-gst-summary-${new Date().toISOString().slice(0, 10)}`,
          businessName: bizName,
          gstin,
          columns,
          rows,
          footerSummary: [
            {label: 'Total Output GST (GSTR-1)', value: formatINR(outputGst)},
            {label: 'Eligible Input GST Credit (Purchases)', value: formatINR(inputGstItc)},
            {
              label: netGstPayable >= 0 ? 'Net GST Payable (GSTR-3B)' : 'Net ITC Carry Forward',
              value: formatINR(Math.abs(netGstPayable)),
            },
          ],
        };
      }

      case 'sales_summary': {
        const grouped = new Map<
          string,
          {bills: number; netRevenue: number; discounts: number; gst: number; total: number}
        >();
        for (const s of completedSales) {
          const day = s.created_at.slice(0, 10);
          const periodKey =
            granularity === 'daily'
              ? day
              : granularity === 'weekly'
                ? getWeekKey(day)
                : day.slice(0, 7);
          const prev = grouped.get(periodKey) ?? {
            bills: 0,
            netRevenue: 0,
            discounts: 0,
            gst: 0,
            total: 0,
          };
          prev.bills += 1;
          prev.netRevenue = round2(prev.netRevenue + getSaleNetRevenue(s));
          prev.discounts = round2(prev.discounts + (s.discount_amount ?? 0));
          prev.gst = round2(prev.gst + (s.gst_amount ?? 0));
          prev.total = round2(prev.total + s.total_amount);
          grouped.set(periodKey, prev);
        }

        const rows = Array.from(grouped.entries())
          .sort(([a], [b]) => b.localeCompare(a))
          .map(([period, v]) => ({
            period,
            bills: v.bills,
            netRevenue: v.netRevenue,
            discounts: v.discounts,
            gst: v.gst,
            total: v.total,
          }));

        const totalNet = rows.reduce((s, r) => s + Number(r.netRevenue), 0);
        const totalBilled = rows.reduce((s, r) => s + Number(r.total), 0);

        return {
          title: `${granularity.charAt(0).toUpperCase() + granularity.slice(1)} Sales Report`,
          subtitle,
          fileNameBase: `stocksmart-sales-${granularity}-${new Date().toISOString().slice(0, 10)}`,
          businessName: bizName,
          gstin,
          columns: [
            {key: 'period', label: 'Period'},
            {key: 'bills', label: 'Bills', align: 'right'},
            {key: 'netRevenue', label: 'Net Revenue (Excl. GST)', align: 'right'},
            {key: 'discounts', label: 'Discounts (₹)', align: 'right'},
            {key: 'gst', label: 'GST (₹)', align: 'right'},
            {key: 'total', label: 'Total Billed (₹)', align: 'right'},
          ],
          rows,
          footerSummary: [
            {label: 'Total Net Revenue (Excl. GST)', value: formatINR(totalNet)},
            {label: 'Total Billed (Incl. GST)', value: formatINR(totalBilled)},
          ],
        };
      }

      case 'product_profit': {
        const analytics = computeStrictProfitAnalytics({
          ...liveData,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
        });
        const filteredRows = analytics.topProducts.filter(
          (r) => categoryFilter === 'ALL' || r.category === categoryFilter,
        );

        return {
          title: 'Product-Wise Profit Report',
          subtitle,
          fileNameBase: `stocksmart-product-profit-${new Date().toISOString().slice(0, 10)}`,
          businessName: bizName,
          gstin,
          columns: [
            {key: 'name', label: 'Product'},
            {key: 'category', label: 'Category'},
            {key: 'qtySold', label: 'Qty Sold', align: 'right'},
            {key: 'netRevenue', label: 'Net Revenue (₹)', align: 'right'},
            {key: 'batchCogs', label: 'Batch COGS (₹)', align: 'right'},
            {key: 'grossProfit', label: 'Gross Profit (₹)', align: 'right'},
            {key: 'marginPct', label: 'Margin %', align: 'right'},
          ],
          rows: filteredRows.map((r) => ({
            name: r.name,
            category: r.category,
            qtySold: r.qtySold,
            netRevenue: r.netRevenue,
            batchCogs: r.batchCogs,
            grossProfit: r.grossProfit,
            marginPct: `${r.marginPct.toFixed(1)}%`,
          })),
          footerSummary: [
            {
              label: 'Total Net Revenue',
              value: formatINR(filteredRows.reduce((s, r) => s + r.netRevenue, 0)),
            },
            {
              label: 'Total Realized Gross Profit',
              value: formatINR(filteredRows.reduce((s, r) => s + r.grossProfit, 0)),
            },
          ],
        };
      }

      case 'category_sales': {
        const analytics = computeStrictProfitAnalytics({
          ...liveData,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
        });
        const rows = analytics.categorySales
          .filter((c) => categoryFilter === 'ALL' || c.category === categoryFilter)
          .map((c) => ({
            category: c.category,
            qtySold: c.qtySold,
            netRevenue: c.netRevenue,
            grossProfit: c.grossProfit,
            sharePct: `${c.sharePct.toFixed(1)}%`,
          }));

        return {
          title: 'Category Sales Report',
          subtitle,
          fileNameBase: `stocksmart-category-sales-${new Date().toISOString().slice(0, 10)}`,
          businessName: bizName,
          gstin,
          columns: [
            {key: 'category', label: 'Category'},
            {key: 'qtySold', label: 'Units Sold', align: 'right'},
            {key: 'netRevenue', label: 'Net Revenue (₹)', align: 'right'},
            {key: 'grossProfit', label: 'Gross Profit (₹)', align: 'right'},
            {key: 'sharePct', label: 'Share %', align: 'right'},
          ],
          rows,
        };
      }

      case 'purchase_history': {
        const rows = liveData.purchases
          .filter((p) => inRange(p.invoice_date))
          .sort((a, b) => b.invoice_date.localeCompare(a.invoice_date))
          .map((p) => ({
            invoice_number: p.invoice_number,
            invoice_date: p.invoice_date,
            supplier_name: p.supplier_name,
            source: p.source === 'ai_ocr' ? 'AI OCR' : 'Manual',
            status: p.payment_status.toUpperCase(),
            gst_amount: round2(p.gst_amount),
            total_amount: round2(p.total_amount),
          }));

        return {
          title: 'Purchase History Report',
          subtitle,
          fileNameBase: `stocksmart-purchases-${new Date().toISOString().slice(0, 10)}`,
          businessName: bizName,
          gstin,
          columns: [
            {key: 'invoice_number', label: 'Invoice No'},
            {key: 'invoice_date', label: 'Date'},
            {key: 'supplier_name', label: 'Supplier'},
            {key: 'source', label: 'Source'},
            {key: 'status', label: 'Status'},
            {key: 'gst_amount', label: 'Input GST (₹)', align: 'right'},
            {key: 'total_amount', label: 'Total (₹)', align: 'right'},
          ],
          rows,
          footerSummary: [
            {
              label: 'Total Purchase Value',
              value: formatINR(rows.reduce((s, r) => s + Number(r.total_amount), 0)),
            },
          ],
        };
      }

      case 'expiry_report': {
        const now = new Date();
        const rows = liveData.batches
          .filter((b) => {
            if (categoryFilter === 'ALL') return true;
            return (prodById.get(b.product_id)?.category ?? 'General') === categoryFilter;
          })
          .sort((a, b) => a.expiry_date.localeCompare(b.expiry_date))
          .map((b) => {
            const bucket = getBatchExpiryBucket(b.expiry_date, now);
            const daysLeft = daysUntilExpiry(b.expiry_date, now);
            return {
              product_name: b.product_name,
              batch_number: b.batch_number,
              expiry_date: b.expiry_date,
              daysLeft,
              bucket: bucket.toUpperCase(),
              qty_available: b.qty_available,
              costValue: round2(b.qty_available * b.purchase_price),
            };
          });

        return {
          title: 'Batch & Expiry Report (FEFO)',
          subtitle,
          fileNameBase: `stocksmart-expiry-report-${new Date().toISOString().slice(0, 10)}`,
          businessName: bizName,
          gstin,
          columns: [
            {key: 'product_name', label: 'Product'},
            {key: 'batch_number', label: 'Batch No'},
            {key: 'expiry_date', label: 'Expiry Date'},
            {key: 'daysLeft', label: 'Days Left', align: 'right'},
            {key: 'bucket', label: 'Status'},
            {key: 'qty_available', label: 'Qty', align: 'right'},
            {key: 'costValue', label: 'Cost Value (₹)', align: 'right'},
          ],
          rows,
        };
      }

      case 'stock_valuation': {
        const rows = liveData.products
          .filter((p) => categoryFilter === 'ALL' || p.category === categoryFilter)
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((p) => {
            const info = computeSellableStock(p, batchesByProd.get(p.product_id) ?? []);
            const costValue = round2(info.sellableQty * p.purchase_price);
            const retailValue = round2(info.sellableQty * p.selling_price);
            return {
              sku: p.sku,
              name: p.name,
              category: p.category,
              sellableQty: `${info.sellableQty} ${p.unit}`,
              purchase_price: round2(p.purchase_price),
              selling_price: round2(p.selling_price),
              costValue,
              retailValue,
            };
          });

        const totalCost = rows.reduce((s, r) => s + Number(r.costValue), 0);
        const totalRetail = rows.reduce((s, r) => s + Number(r.retailValue), 0);

        return {
          title: 'Stock Valuation Report (Unrealized Inventory)',
          subtitle,
          fileNameBase: `stocksmart-stock-valuation-${new Date().toISOString().slice(0, 10)}`,
          businessName: bizName,
          gstin,
          columns: [
            {key: 'sku', label: 'SKU'},
            {key: 'name', label: 'Product'},
            {key: 'category', label: 'Category'},
            {key: 'sellableQty', label: 'Sellable Stock', align: 'right'},
            {key: 'purchase_price', label: 'Buy Rate (₹)', align: 'right'},
            {key: 'costValue', label: 'Cost Value (₹)', align: 'right'},
            {key: 'retailValue', label: 'Retail Value (₹)', align: 'right'},
          ],
          rows,
          footerSummary: [
            {label: 'Total Sellable Stock Cost Value (Unrealized)', value: formatINR(totalCost)},
            {label: 'Estimated Retail Value (Not Counted as Profit)', value: formatINR(totalRetail)},
          ],
        };
      }

      case 'supplier_report': {
        const rows = liveData.suppliers.map((sup) => {
          const supPurchases = liveData.purchases.filter(
            (p) => p.supplier_id === sup.supplier_id && inRange(p.invoice_date),
          );
          const supPayments = liveData.payments.filter(
            (pay) =>
              pay.party_type === 'supplier' &&
              pay.party_id === sup.supplier_id &&
              inRange(pay.created_at),
          );
          return {
            name: sup.name,
            phone: sup.phone,
            gstin: sup.gstin ?? '—',
            bills: supPurchases.length,
            purchased: round2(supPurchases.reduce((s, p) => s + p.total_amount, 0)),
            paid: round2(supPayments.reduce((s, p) => s + p.amount, 0)),
            payable: round2(sup.balance_payable),
          };
        });

        return {
          title: 'Supplier Payables & Purchase Report',
          subtitle,
          fileNameBase: `stocksmart-suppliers-${new Date().toISOString().slice(0, 10)}`,
          businessName: bizName,
          gstin,
          columns: [
            {key: 'name', label: 'Supplier'},
            {key: 'phone', label: 'Phone'},
            {key: 'gstin', label: 'GSTIN'},
            {key: 'bills', label: 'Bills', align: 'right'},
            {key: 'purchased', label: 'Purchased (₹)', align: 'right'},
            {key: 'paid', label: 'Paid (₹)', align: 'right'},
            {key: 'payable', label: 'Payable (₹)', align: 'right'},
          ],
          rows,
          footerSummary: [
            {
              label: 'Total Outstanding Payables',
              value: formatINR(rows.reduce((s, r) => s + Number(r.payable), 0)),
            },
          ],
        };
      }

      case 'expense_report': {
        const rows = liveData.expenses
          .filter((e) => inRange(e.expense_date))
          .sort((a, b) => b.expense_date.localeCompare(a.expense_date))
          .map((e) => ({
            expense_date: e.expense_date,
            category: e.category,
            description: e.description,
            payment_mode: e.payment_mode.toUpperCase(),
            amount: round2(e.amount),
          }));

        return {
          title: 'Business Expense Report',
          subtitle,
          fileNameBase: `stocksmart-expenses-${new Date().toISOString().slice(0, 10)}`,
          businessName: bizName,
          gstin,
          columns: [
            {key: 'expense_date', label: 'Date'},
            {key: 'category', label: 'Category'},
            {key: 'description', label: 'Description'},
            {key: 'payment_mode', label: 'Mode'},
            {key: 'amount', label: 'Amount (₹)', align: 'right'},
          ],
          rows,
          footerSummary: [
            {
              label: 'Total Expenses',
              value: formatINR(rows.reduce((s, r) => s + Number(r.amount), 0)),
            },
          ],
        };
      }
    }
  }, [liveData, reportId, granularity, startDate, endDate, categoryFilter, activeBusiness]);

  if (!perms.canViewReports) {
    return (
      <RoleRestrictedNotice
        language={language}
        activeRole={activeRole}
        featureName={isHi ? 'GST और बिज़नेस रिपोर्ट्स' : 'Reports & GST Exports'}
        onGoToPos={onGoToPos}
      />
    );
  }

  if (!liveData || !builtReport) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        <div className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      </div>
    );
  }

  const triggerExport = (format: 'pdf' | 'csv' | 'xlsx') => {
    if (format === 'pdf') exportReportPdf(builtReport);
    if (format === 'csv') exportReportCsv(builtReport);
    if (format === 'xlsx') exportReportXlsx(builtReport);
    setToast(`Exported ${builtReport.title} as .${format.toUpperCase()}`);
    setTimeout(() => setToast(null), 3000);
  };

  const applyQuickRange = (days: number | 'all') => {
    if (days === 'all') {
      setStartDate('');
      setEndDate('');
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const start = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    setStartDate(start);
    setEndDate(today);
  };

  return (
    <div className="space-y-6">
      {/* Header & Export Toolbar */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#0F172A]">
            {isHi ? 'रिपोर्ट्स हब और GST एक्सपोर्ट (GSTR-1 / 3B)' : 'Reports Hub & GST Exports'}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {isHi
              ? 'तारीख और कैटेगरी फ़िल्टर के साथ सभी 9 बिज़नेस और GST रिपोर्ट PDF, CSV या Excel (.xlsx) में एक्सपोर्ट करें।'
              : 'Filter by date range or category and export any of 9 store & GST reports to PDF, CSV, or Excel (.xlsx).'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => triggerExport('pdf')}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#2563EB] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#1D4ED8] whitespace-nowrap"
          >
            <FileText className="h-4 w-4" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={() => triggerExport('csv')}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-[#0F172A] hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="h-4 w-4 text-[#10B981]" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() => triggerExport('xlsx')}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-[#0F172A] hover:bg-slate-50 whitespace-nowrap"
          >
            <FileSpreadsheet className="h-4 w-4 text-[#10B981]" />
            <span>Excel (.xlsx)</span>
          </button>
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

      {/* Report Selector Tabs */}
      <div className="flex flex-wrap gap-1.5">
        {REPORT_TABS.map((tab) => {
          const active = reportId === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setReportId(tab.id)}
              className={`min-h-[40px] rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#0F172A] text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {isHi ? tab.labelHi : tab.labelEn}
            </button>
          );
        })}
      </div>

      {/* Filters Card */}
      <section className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-center gap-1.5 self-center text-xs font-bold text-slate-500">
          <Filter className="h-4 w-4" />
          <span>{isHi ? 'फ़िल्टर:' : 'Filters:'}</span>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-500">From Date</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="mt-1 min-h-[38px] rounded-xl border border-slate-200 px-2.5 font-mono text-xs text-[#0F172A]"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-500">To Date</label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="mt-1 min-h-[38px] rounded-xl border border-slate-200 px-2.5 font-mono text-xs text-[#0F172A]"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-500">Category</label>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="mt-1 min-h-[38px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs text-[#0F172A]"
          >
            <option value="ALL">All Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        {reportId === 'sales_summary' && (
          <div>
            <label className="block text-[11px] font-semibold text-slate-500">Granularity</label>
            <select
              value={granularity}
              onChange={(e) => setGranularity(e.target.value as SalesGranularity)}
              className="mt-1 min-h-[38px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-[#0F172A]"
            >
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
          </div>
        )}

        <div className="ml-auto flex flex-wrap gap-1">
          {[
            {label: '7D', val: 7 as const},
            {label: '30D', val: 30 as const},
            {label: '90D', val: 90 as const},
            {label: 'All', val: 'all' as const},
          ].map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => applyQuickRange(p.val)}
              className="min-h-[34px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              {p.label}
            </button>
          ))}
        </div>
      </section>

      {/* Live Report Table */}
      <section className="rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Table2 className="h-4 w-4 text-[#2563EB]" />
            <div>
              <h3 className="font-display text-sm font-bold text-[#0F172A]">{builtReport.title}</h3>
              <p className="text-xs text-slate-500">{builtReport.subtitle}</p>
            </div>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            {builtReport.rows.length} rows
          </span>
        </div>

        {builtReport.rows.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-slate-500">
            No records found for this report and filter selection.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  {builtReport.columns.map((col) => (
                    <th
                      key={col.key}
                      className={`px-4 py-2.5 whitespace-nowrap ${
                        col.align === 'right' ? 'text-right' : 'text-left'
                      }`}
                    >
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {builtReport.rows.map((row, rIdx) => (
                  <tr key={`rep-row-${rIdx}`} className="hover:bg-slate-50/70">
                    {builtReport.columns.map((col) => {
                      const val = row[col.key];
                      const displayVal =
                        typeof val === 'number' && col.label.includes('₹')
                          ? formatINR(val)
                          : String(val ?? '—');
                      return (
                        <td
                          key={col.key}
                          className={`px-4 py-3 ${
                            col.align === 'right'
                              ? 'text-right font-mono font-semibold text-[#0F172A] tabular-nums'
                              : 'text-slate-700'
                          }`}
                        >
                          {displayVal}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {builtReport.footerSummary && builtReport.footerSummary.length > 0 && (
          <div className="flex flex-wrap items-center justify-end gap-6 border-t border-slate-200 bg-slate-50/70 px-5 py-3.5">
            {builtReport.footerSummary.map((item) => (
              <div key={item.label} className="text-right">
                <div className="text-[11px] text-slate-500">{item.label}</div>
                <div className="font-mono text-sm font-bold text-[#0F172A] tabular-nums">
                  {item.value}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
