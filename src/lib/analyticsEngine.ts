import type {
  ExpenseRecord,
  ProductBatchRecord,
  ProductRecord,
  PurchaseRecord,
  SaleItemRecord,
  SaleRecord,
} from '../db/offlineDb';
import {computeSellableStock} from './inventoryEngine';
import {round2} from './posCheckoutEngine';

/**
 * STRICT FINANCIAL FORMULAS:
 * - Net Sales Revenue = Net taxable sales after discounts, strictly EXCLUDING GST
 * - Actual Batch COGS = Exact FEFO batch cost recorded at checkout
 * - Gross Profit = Net Sales Revenue - Actual Batch COGS
 * - Profit Margin (%) = (Gross Profit / Net Sales Revenue) * 100
 * - Estimated Net Profit = Gross Profit - Total Expenses
 * - NEVER counts unsold inventory value as realized profit.
 */
export interface StrictProfitSummary {
  completedBillsCount: number;
  grossBilledInclGst: number;
  totalDiscounts: number;
  gstCollected: number;
  netSalesRevenue: number;
  actualBatchCogs: number;
  grossProfit: number;
  profitMarginPct: number;
  totalExpenses: number;
  estimatedNetProfit: number;
  /** Shown separately for transparency — strictly excluded from profit calculations */
  unsoldInventoryCostValue: number;
}

export interface DailySalesPoint {
  date: string;
  label: string;
  netRevenue: number;
  totalBilled: number;
  gst: number;
  bills: number;
}

export interface MonthlyRevenuePoint {
  month: string;
  label: string;
  netRevenue: number;
  totalBilled: number;
  grossProfit: number;
}

export interface ProfitTrendPoint {
  date: string;
  label: string;
  grossProfit: number;
  expenses: number;
  netProfit: number;
}

export interface TopProductMetric {
  product_id: string;
  name: string;
  category: string;
  qtySold: number;
  netRevenue: number;
  batchCogs: number;
  grossProfit: number;
  marginPct: number;
}

export interface CategorySalesMetric {
  category: string;
  netRevenue: number;
  grossProfit: number;
  qtySold: number;
  sharePct: number;
}

export interface PurchaseVsSalesPoint {
  month: string;
  label: string;
  sales: number;
  purchases: number;
}

export interface ReorderPrediction {
  product_id: string;
  product_name: string;
  category: string;
  current_stock: number;
  unit: string;
  avg_daily_sales: number;
  days_remaining: number;
  recommended_qty: number;
  urgency: 'critical' | 'soon';
  reason: string;
}

export interface DeadStockAlert {
  product_id: string;
  product_name: string;
  category: string;
  current_stock: number;
  unit: string;
  tied_up_cost: number;
  days_unsold: number;
  suggested_discount_pct: number;
  action_tip: string;
}

export interface LocalBusinessInsights {
  summary: string;
  reorder_alerts: ReorderPrediction[];
  dead_stock_alerts: DeadStockAlert[];
  source: 'supabase_edge' | 'server_proxy' | 'local_deterministic';
  generated_at: string;
}

export function getSaleNetRevenue(sale: SaleRecord): number {
  // Strictly after discounts, excluding GST
  if (typeof sale.subtotal === 'number' && sale.subtotal > 0) {
    return round2(Math.max(0, sale.subtotal - (sale.discount_amount ?? 0)));
  }
  return round2(Math.max(0, sale.total_amount - (sale.gst_amount ?? 0)));
}

export function getSaleItemNetRevenue(item: SaleItemRecord): number {
  const gross = item.qty * item.unit_price;
  const disc = item.discount_amount ?? 0;
  return round2(Math.max(0, gross - disc));
}

function formatShortDate(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('en-IN', {day: '2-digit', month: 'short'});
}

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  const d = new Date(y, m - 1, 1);
  return d.toLocaleDateString('en-IN', {month: 'short', year: '2-digit'});
}

export function computeStrictProfitAnalytics(params: {
  sales: SaleRecord[];
  saleItems: SaleItemRecord[];
  expenses: ExpenseRecord[];
  purchases: PurchaseRecord[];
  products: ProductRecord[];
  batches: ProductBatchRecord[];
  startDate?: string;
  endDate?: string;
}): {
  summary: StrictProfitSummary;
  dailySales: DailySalesPoint[];
  monthlyRevenue: MonthlyRevenuePoint[];
  profitTrend: ProfitTrendPoint[];
  topProducts: TopProductMetric[];
  categorySales: CategorySalesMetric[];
  purchaseVsSales: PurchaseVsSalesPoint[];
} {
  const {startDate, endDate} = params;
  const inRange = (isoDateOrTs: string): boolean => {
    const day = isoDateOrTs.slice(0, 10);
    if (startDate && day < startDate) return false;
    if (endDate && day > endDate) return false;
    return true;
  };

  const completedSales = params.sales.filter(
    (s) => s.status === 'completed' && inRange(s.created_at),
  );
  const completedSaleIds = new Set(completedSales.map((s) => s.sale_id));
  const filteredSaleItems = params.saleItems.filter((si) => completedSaleIds.has(si.sale_id));
  const filteredExpenses = params.expenses.filter((e) => inRange(e.expense_date));
  const filteredPurchases = params.purchases.filter((p) => inRange(p.invoice_date));

  let grossBilledInclGst = 0;
  let totalDiscounts = 0;
  let gstCollected = 0;
  let netSalesRevenue = 0;
  let actualBatchCogs = 0;

  const dailyMap = new Map<
    string,
    {netRevenue: number; totalBilled: number; gst: number; bills: number; grossProfit: number; expenses: number}
  >();
  const monthlyMap = new Map<
    string,
    {netRevenue: number; totalBilled: number; grossProfit: number; purchases: number}
  >();

  for (const sale of completedSales) {
    const netRev = getSaleNetRevenue(sale);
    const cogs = round2(Math.max(0, sale.cost_amount ?? 0));
    const saleGrossProfit = round2(netRev - cogs);

    grossBilledInclGst += sale.total_amount;
    totalDiscounts += sale.discount_amount ?? 0;
    gstCollected += sale.gst_amount ?? 0;
    netSalesRevenue += netRev;
    actualBatchCogs += cogs;

    const day = sale.created_at.slice(0, 10);
    const prevDay = dailyMap.get(day) ?? {
      netRevenue: 0,
      totalBilled: 0,
      gst: 0,
      bills: 0,
      grossProfit: 0,
      expenses: 0,
    };
    prevDay.netRevenue = round2(prevDay.netRevenue + netRev);
    prevDay.totalBilled = round2(prevDay.totalBilled + sale.total_amount);
    prevDay.gst = round2(prevDay.gst + (sale.gst_amount ?? 0));
    prevDay.bills += 1;
    prevDay.grossProfit = round2(prevDay.grossProfit + saleGrossProfit);
    dailyMap.set(day, prevDay);

    const month = day.slice(0, 7);
    const prevMonth = monthlyMap.get(month) ?? {
      netRevenue: 0,
      totalBilled: 0,
      grossProfit: 0,
      purchases: 0,
    };
    prevMonth.netRevenue = round2(prevMonth.netRevenue + netRev);
    prevMonth.totalBilled = round2(prevMonth.totalBilled + sale.total_amount);
    prevMonth.grossProfit = round2(prevMonth.grossProfit + saleGrossProfit);
    monthlyMap.set(month, prevMonth);
  }

  let totalExpenses = 0;
  for (const exp of filteredExpenses) {
    totalExpenses += exp.amount;
    const day = exp.expense_date.slice(0, 10);
    const prevDay = dailyMap.get(day) ?? {
      netRevenue: 0,
      totalBilled: 0,
      gst: 0,
      bills: 0,
      grossProfit: 0,
      expenses: 0,
    };
    prevDay.expenses = round2(prevDay.expenses + exp.amount);
    dailyMap.set(day, prevDay);
  }

  for (const pur of filteredPurchases) {
    const month = pur.invoice_date.slice(0, 7);
    const prevMonth = monthlyMap.get(month) ?? {
      netRevenue: 0,
      totalBilled: 0,
      grossProfit: 0,
      purchases: 0,
    };
    prevMonth.purchases = round2(prevMonth.purchases + pur.total_amount);
    monthlyMap.set(month, prevMonth);
  }

  netSalesRevenue = round2(netSalesRevenue);
  actualBatchCogs = round2(actualBatchCogs);
  const grossProfit = round2(netSalesRevenue - actualBatchCogs);
  const profitMarginPct =
    netSalesRevenue > 0 ? round2((grossProfit / netSalesRevenue) * 100) : 0;
  totalExpenses = round2(totalExpenses);
  const estimatedNetProfit = round2(grossProfit - totalExpenses);

  // Compute unsold inventory value strictly for reference (NEVER included in profit)
  const batchesByProd = new Map<string, ProductBatchRecord[]>();
  for (const b of params.batches) {
    const arr = batchesByProd.get(b.product_id) ?? [];
    arr.push(b);
    batchesByProd.set(b.product_id, arr);
  }
  const unsoldInventoryCostValue = round2(
    params.products.reduce((sum, p) => {
      const info = computeSellableStock(p, batchesByProd.get(p.product_id) ?? []);
      return sum + info.sellableQty * p.purchase_price;
    }, 0),
  );

  // Build product & category breakdowns
  const productById = new Map(params.products.map((p) => [p.product_id, p]));
  const saleBillDiscountShare = new Map<string, number>();
  for (const sale of completedSales) {
    const itemsTotalAfterItemDisc = Math.max(
      1,
      sale.subtotal - (sale.item_discount_total ?? 0),
    );
    const billDisc = sale.bill_discount_amount ?? 0;
    saleBillDiscountShare.set(sale.sale_id, billDisc / itemsTotalAfterItemDisc);
  }

  const prodStatsMap = new Map<
    string,
    {name: string; category: string; qtySold: number; netRevenue: number; batchCogs: number}
  >();
  const catStatsMap = new Map<
    string,
    {netRevenue: number; grossProfit: number; qtySold: number}
  >();

  for (const item of filteredSaleItems) {
    const prod = productById.get(item.product_id);
    const category = prod?.category ?? 'General';
    const rawNet = getSaleItemNetRevenue(item);
    const billShare = saleBillDiscountShare.get(item.sale_id) ?? 0;
    const itemNetRevenue = round2(Math.max(0, rawNet * (1 - billShare)));
    const itemCogs = round2(item.qty * (item.cost_price ?? prod?.purchase_price ?? 0));
    const itemGp = round2(itemNetRevenue - itemCogs);

    const prevProd = prodStatsMap.get(item.product_id) ?? {
      name: item.product_name,
      category,
      qtySold: 0,
      netRevenue: 0,
      batchCogs: 0,
    };
    prevProd.qtySold = Math.round((prevProd.qtySold + item.qty) * 1000) / 1000;
    prevProd.netRevenue = round2(prevProd.netRevenue + itemNetRevenue);
    prevProd.batchCogs = round2(prevProd.batchCogs + itemCogs);
    prodStatsMap.set(item.product_id, prevProd);

    const prevCat = catStatsMap.get(category) ?? {netRevenue: 0, grossProfit: 0, qtySold: 0};
    prevCat.netRevenue = round2(prevCat.netRevenue + itemNetRevenue);
    prevCat.grossProfit = round2(prevCat.grossProfit + itemGp);
    prevCat.qtySold = Math.round((prevCat.qtySold + item.qty) * 1000) / 1000;
    catStatsMap.set(category, prevCat);
  }

  const sortedDays = Array.from(dailyMap.entries()).sort(([a], [b]) => a.localeCompare(b));
  const dailySales: DailySalesPoint[] = sortedDays.map(([date, v]) => ({
    date,
    label: formatShortDate(date),
    netRevenue: v.netRevenue,
    totalBilled: v.totalBilled,
    gst: v.gst,
    bills: v.bills,
  }));

  const profitTrend: ProfitTrendPoint[] = sortedDays.map(([date, v]) => ({
    date,
    label: formatShortDate(date),
    grossProfit: v.grossProfit,
    expenses: v.expenses,
    netProfit: round2(v.grossProfit - v.expenses),
  }));

  const sortedMonths = Array.from(monthlyMap.entries()).sort(([a], [b]) => a.localeCompare(b));
  const monthlyRevenue: MonthlyRevenuePoint[] = sortedMonths.map(([month, v]) => ({
    month,
    label: formatMonthLabel(month),
    netRevenue: v.netRevenue,
    totalBilled: v.totalBilled,
    grossProfit: v.grossProfit,
  }));

  const purchaseVsSales: PurchaseVsSalesPoint[] = sortedMonths.map(([month, v]) => ({
    month,
    label: formatMonthLabel(month),
    sales: v.totalBilled,
    purchases: v.purchases,
  }));

  const topProducts: TopProductMetric[] = Array.from(prodStatsMap.entries())
    .map(([product_id, v]) => {
      const gp = round2(v.netRevenue - v.batchCogs);
      const marginPct = v.netRevenue > 0 ? round2((gp / v.netRevenue) * 100) : 0;
      return {
        product_id,
        name: v.name,
        category: v.category,
        qtySold: v.qtySold,
        netRevenue: v.netRevenue,
        batchCogs: v.batchCogs,
        grossProfit: gp,
        marginPct,
      };
    })
    .sort((a, b) => b.netRevenue - a.netRevenue);

  const totalCatRev = Array.from(catStatsMap.values()).reduce((s, c) => s + c.netRevenue, 0);
  const categorySales: CategorySalesMetric[] = Array.from(catStatsMap.entries())
    .map(([category, v]) => ({
      category,
      netRevenue: v.netRevenue,
      grossProfit: v.grossProfit,
      qtySold: v.qtySold,
      sharePct: totalCatRev > 0 ? round2((v.netRevenue / totalCatRev) * 100) : 0,
    }))
    .sort((a, b) => b.netRevenue - a.netRevenue);

  return {
    summary: {
      completedBillsCount: completedSales.length,
      grossBilledInclGst: round2(grossBilledInclGst),
      totalDiscounts: round2(totalDiscounts),
      gstCollected: round2(gstCollected),
      netSalesRevenue,
      actualBatchCogs,
      grossProfit,
      profitMarginPct,
      totalExpenses,
      estimatedNetProfit,
      unsoldInventoryCostValue,
    },
    dailySales,
    monthlyRevenue,
    profitTrend,
    topProducts,
    categorySales,
    purchaseVsSales,
  };
}

/**
 * Deterministic Local Insights Engine (always works offline and serves as rich structured input
 * for the online Gemini AI Proxy 'business_insights' endpoint).
 */
export function computeDeterministicInsights(params: {
  products: ProductRecord[];
  batches: ProductBatchRecord[];
  sales: SaleRecord[];
  saleItems: SaleItemRecord[];
}): LocalBusinessInsights {
  const nowMs = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  const lookbackDays = 30;
  const lookbackStartMs = nowMs - lookbackDays * dayMs;

  const completedSales = params.sales.filter((s) => s.status === 'completed');
  const saleDateById = new Map(completedSales.map((s) => [s.sale_id, new Date(s.created_at).getTime()]));

  const recentQtyByProd = new Map<string, number>();
  const lastSoldMsByProd = new Map<string, number>();

  for (const item of params.saleItems) {
    const saleMs = saleDateById.get(item.sale_id);
    if (!saleMs || Number.isNaN(saleMs)) continue;

    const prevLast = lastSoldMsByProd.get(item.product_id) ?? 0;
    if (saleMs > prevLast) lastSoldMsByProd.set(item.product_id, saleMs);

    if (saleMs >= lookbackStartMs) {
      recentQtyByProd.set(item.product_id, (recentQtyByProd.get(item.product_id) ?? 0) + item.qty);
    }
  }

  const batchesByProd = new Map<string, ProductBatchRecord[]>();
  for (const b of params.batches) {
    const arr = batchesByProd.get(b.product_id) ?? [];
    arr.push(b);
    batchesByProd.set(b.product_id, arr);
  }

  // Active span in days (at least 1 day, up to 30 days) so fresh demo/new stores get realistic daily velocity
  const recentTimestamps = completedSales
    .map((s) => new Date(s.created_at).getTime())
    .filter((ms) => !Number.isNaN(ms) && ms >= lookbackStartMs);
  const earliestRecent = recentTimestamps.length > 0 ? Math.min(...recentTimestamps) : nowMs;
  const velocityWindowDays = Math.max(1, Math.min(30, Math.ceil((nowMs - earliestRecent) / dayMs) || 1));

  const reorderAlerts: ReorderPrediction[] = [];
  const deadStockAlerts: DeadStockAlert[] = [];

  for (const prod of params.products) {
    const stockInfo = computeSellableStock(prod, batchesByProd.get(prod.product_id) ?? []);
    const sellable = stockInfo.sellableQty;
    const recentSold = recentQtyByProd.get(prod.product_id) ?? 0;
    const avgDaily = recentSold / velocityWindowDays;

    // 1. Smart Reorder Prediction
    const daysRemaining = avgDaily > 0 ? Math.floor(sellable / avgDaily) : sellable <= prod.min_stock_alert ? 0 : 999;
    const isLow = sellable <= prod.min_stock_alert;

    if (isLow || (avgDaily > 0 && daysRemaining <= 10)) {
      const target14DayCover = Math.ceil(Math.max(avgDaily * 14, prod.min_stock_alert * 2, 5));
      const recommendedQty = Math.max(1, Math.ceil(target14DayCover - sellable));
      const urgency: 'critical' | 'soon' = sellable <= 0 || daysRemaining <= 3 || isLow ? 'critical' : 'soon';
      reorderAlerts.push({
        product_id: prod.product_id,
        product_name: prod.name,
        category: prod.category,
        current_stock: sellable,
        unit: prod.unit,
        avg_daily_sales: round2(avgDaily),
        days_remaining: daysRemaining >= 999 ? 0 : daysRemaining,
        recommended_qty: recommendedQty,
        urgency,
        reason:
          sellable <= 0
            ? `Out of stock (min alert ${prod.min_stock_alert} ${prod.unit}). Reorder immediately.`
            : avgDaily > 0
              ? `Selling ~${avgDaily.toFixed(1)} ${prod.unit}/day — ~${daysRemaining} days of stock left.`
              : `Below minimum stock threshold (${sellable} ≤ ${prod.min_stock_alert} ${prod.unit}).`,
      });
    }

    // 2. Dead-Stock Alert (unsold for 60+ days, or never sold & sitting in stock)
    if (sellable > 0) {
      const lastSold = lastSoldMsByProd.get(prod.product_id);
      const updatedMs = new Date(prod.updated_at).getTime();
      const daysSinceLastSale = lastSold
        ? Math.floor((nowMs - lastSold) / dayMs)
        : !Number.isNaN(updatedMs)
          ? Math.max(60, Math.floor((nowMs - updatedMs) / dayMs))
          : 60;

      if (daysSinceLastSale >= 60) {
        const tiedUpCost = round2(sellable * prod.purchase_price);
        const marginPct =
          prod.selling_price > 0
            ? ((prod.selling_price - prod.purchase_price) / prod.selling_price) * 100
            : 15;
        const suggestedDiscount =
          daysSinceLastSale >= 120
            ? Math.min(35, Math.max(20, Math.round(marginPct * 0.9)))
            : daysSinceLastSale >= 90
              ? Math.min(25, Math.max(15, Math.round(marginPct * 0.75)))
              : Math.min(20, Math.max(10, Math.round(marginPct * 0.6)));

        deadStockAlerts.push({
          product_id: prod.product_id,
          product_name: prod.name,
          category: prod.category,
          current_stock: sellable,
          unit: prod.unit,
          tied_up_cost: tiedUpCost,
          days_unsold: daysSinceLastSale,
          suggested_discount_pct: suggestedDiscount,
          action_tip: `Unsold for ${daysSinceLastSale}+ days (${sellable} ${prod.unit}, ₹${tiedUpCost.toFixed(0)} capital tied up). Offer ${suggestedDiscount}% clearance discount or bundle deal.`,
        });
      }
    }
  }

  reorderAlerts.sort((a, b) => a.days_remaining - b.days_remaining || b.avg_daily_sales - a.avg_daily_sales);
  deadStockAlerts.sort((a, b) => b.tied_up_cost - a.tied_up_cost);

  const summary =
    reorderAlerts.length === 0 && deadStockAlerts.length === 0
      ? 'Inventory velocity looks healthy with no urgent stockouts or 60+ day dead stock detected.'
      : `Detected ${reorderAlerts.length} smart reorder alert${reorderAlerts.length === 1 ? '' : 's'} and ${deadStockAlerts.length} slow/dead-stock item${deadStockAlerts.length === 1 ? '' : 's'} across ${params.products.length} active SKUs.`;

  return {
    summary,
    reorder_alerts: reorderAlerts.slice(0, 8),
    dead_stock_alerts: deadStockAlerts.slice(0, 8),
    source: 'local_deterministic',
    generated_at: new Date().toISOString(),
  };
}
