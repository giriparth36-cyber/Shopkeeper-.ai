import React, {useMemo, useState} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Database,
  Loader2,
  PackageCheck,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  TrendingUp,
  WifiOff,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {loadSampleStoreData} from '../../db/demoData';
import {offlineDb, type TeamRole} from '../../db/offlineDb';
import {formatINR, type Language} from '../../i18n';
import {
  fetchAiBusinessInsights,
  type AiBusinessInsightsPayload,
} from '../../lib/aiProxyClient';
import {
  computeDeterministicInsights,
  computeStrictProfitAnalytics,
} from '../../lib/analyticsEngine';
import {getRolePermissions} from '../../lib/rbac';
import {RoleRestrictedNotice} from '../rbac/RoleRestrictedNotice';

interface ProfitViewProps {
  language: Language;
  activeRole: TeamRole;
  activeBusinessId: string;
  onOpenExpensesTab?: () => void;
  onOpenReportsTab?: () => void;
  onGoToPos?: () => void;
}

type DatePreset = '7d' | '30d' | '90d' | 'all';

const CHART_COLORS = ['#2563EB', '#10B981', '#F59E0B', '#0F172A', '#6366F1', '#0891B2'];

function getStartDateForPreset(preset: DatePreset): string | undefined {
  if (preset === 'all') return undefined;
  const days = preset === '7d' ? 7 : preset === '30d' ? 30 : 90;
  const d = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export const ProfitView: React.FC<ProfitViewProps> = ({
  language,
  activeRole,
  activeBusinessId,
  onOpenExpensesTab,
  onOpenReportsTab,
  onGoToPos,
}) => {
  const isHi = language === 'hi';
  const perms = getRolePermissions(activeRole);

  const [preset, setPreset] = useState<DatePreset>('all');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<{
    data: AiBusinessInsightsPayload;
    provider: 'supabase_edge' | 'server_proxy';
    quota?: {used: number; limit: number; remaining: number};
  } | null>(null);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [loadingSample, setLoadingSample] = useState(false);

  const liveData = useLiveQuery(async () => {
    const [sales, saleItems, expenses, purchases, products, batches] = await Promise.all([
      offlineDb.sales.toArray(),
      offlineDb.sale_items.toArray(),
      offlineDb.expenses.toArray(),
      offlineDb.purchases.toArray(),
      offlineDb.products.toArray(),
      offlineDb.product_batches.toArray(),
    ]);
    return {sales, saleItems, expenses, purchases, products, batches};
  }, []);

  const analytics = useMemo(() => {
    if (!liveData) return null;
    return computeStrictProfitAnalytics({
      ...liveData,
      startDate: getStartDateForPreset(preset),
    });
  }, [liveData, preset]);

  const deterministicInsights = useMemo(() => {
    if (!liveData) return null;
    return computeDeterministicInsights({
      products: liveData.products,
      batches: liveData.batches,
      sales: liveData.sales,
      saleItems: liveData.saleItems,
    });
  }, [liveData]);

  // Strict RBAC UI Guard — Staff cannot view Net Profit / Margin
  if (!perms.canViewNetProfit) {
    return (
      <RoleRestrictedNotice
        language={language}
        activeRole={activeRole}
        featureName={isHi ? 'मुनाफा और वित्तीय विश्लेषण' : 'Profit & Financial Analytics'}
        onGoToPos={onGoToPos}
      />
    );
  }

  if (!liveData || !analytics || !deterministicInsights) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        </div>
      </div>
    );
  }

  const {summary} = analytics;
  const isEmpty =
    liveData.sales.length === 0 &&
    liveData.expenses.length === 0 &&
    liveData.products.length === 0;

  const handleRunAiInsights = async () => {
    setAiNotice(null);
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setAiNotice(
        isHi
          ? 'ऑफलाइन मोड सक्रिय है — नीचे स्थानीय वेलोसिटी और डेड-स्टॉक विश्लेषण दिखाया जा रहा है।'
          : 'Offline Mode detected — showing deterministic local velocity & dead-stock insights.',
      );
      return;
    }

    setAiLoading(true);
    try {
      const snapshot = {
        profit_summary: {
          net_sales_revenue_excl_gst: summary.netSalesRevenue,
          actual_batch_cogs: summary.actualBatchCogs,
          gross_profit: summary.grossProfit,
          profit_margin_pct: summary.profitMarginPct,
          total_expenses: summary.totalExpenses,
          estimated_net_profit: summary.estimatedNetProfit,
        },
        top_products: analytics.topProducts.slice(0, 8),
        reorder_candidates: deterministicInsights.reorder_alerts,
        dead_stock_candidates: deterministicInsights.dead_stock_alerts,
      };
      const res = await fetchAiBusinessInsights({
        businessId: activeBusinessId,
        inventorySnapshot: snapshot,
      });
      setAiResult(res);
      setAiNotice(
        res.provider === 'supabase_edge'
          ? 'Updated live via Supabase Edge AI Proxy'
          : 'Updated live via Secure Server AI Proxy',
      );
    } catch (err) {
      setAiNotice(
        `${err instanceof Error ? err.message : 'AI Advisor unavailable'} — showing local deterministic insights.`,
      );
    } finally {
      setAiLoading(false);
    }
  };

  if (isEmpty) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-[#10B981]">
          <TrendingUp className="h-6 w-6" />
        </div>
        <h2 className="mt-4 font-display text-lg font-bold text-[#0F172A]">
          {isHi ? 'अभी कोई बिक्री या खर्च डेटा नहीं है' : 'No Sales or Expense Data Yet'}
        </h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
          {isHi
            ? 'POS बिल बनाएं या सैंपल डेटा लोड करें ताकि सटीक Gross Profit, Margin % और Recharts ग्राफ देख सकें।'
            : 'Complete POS bills or load sample Kirana store data to inspect real Gross Profit, Margin %, charts, and AI reorder insights.'}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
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
            {loadingSample ? 'Loading…' : 'Load Sample Store Data'}
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Timeframe Filter */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#0F172A]">
            {isHi ? 'मुनाफा विश्लेषण और AI बिज़नेस इनसाइट्स' : 'Profit Analytics & AI Insights'}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {isHi
              ? 'वास्तविक बैच COGS, GST-मुक्त नेट बिक्री और खर्चों के आधार पर सटीक लाभ गणना।'
              : 'Exact Gross Profit, Margin %, and Estimated Net Profit computed strictly from realized sales and actual batch COGS.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
            {(
              [
                {id: '7d', label: '7D'},
                {id: '30d', label: '30D'},
                {id: '90d', label: '90D'},
                {id: 'all', label: isHi ? 'सभी' : 'All'},
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPreset(opt.id)}
                className={`min-h-[36px] rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                  preset === opt.id
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-slate-600 hover:text-[#0F172A]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {onOpenExpensesTab && (
            <button
              type="button"
              onClick={onOpenExpensesTab}
              className="inline-flex min-h-[42px] items-center rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-50 whitespace-nowrap"
            >
              {isHi ? 'खर्च दर्ज करें' : 'Manage Expenses'}
            </button>
          )}
          {onOpenReportsTab && (
            <button
              type="button"
              onClick={onOpenReportsTab}
              className="inline-flex min-h-[42px] items-center rounded-xl bg-[#0F172A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
            >
              {isHi ? 'रिपोर्ट और GST एक्सपोर्ट' : 'Export Reports'}
            </button>
          )}
        </div>
      </div>

      {/* Strict Financial Formula KPI Strip */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">
            {isHi ? 'नेट बिक्री राजस्व (GST छोड़कर)' : 'Net Sales Revenue (Excl. GST)'}
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-[#2563EB] tabular-nums">
            {formatINR(summary.netSalesRevenue)}
          </div>
          <div className="mt-1.5 font-mono text-[11px] text-slate-500 tabular-nums">
            Billed {formatINR(summary.grossBilledInclGst)} · GST {formatINR(summary.gstCollected)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">
            {isHi ? 'सकल लाभ (Gross Profit)' : 'Gross Profit (Net Rev − Batch COGS)'}
          </div>
          <div
            className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
              summary.grossProfit >= 0 ? 'text-[#10B981]' : 'text-red-600'
            }`}
          >
            {formatINR(summary.grossProfit)}
          </div>
          <div className="mt-1.5 font-mono text-[11px] text-slate-500 tabular-nums">
            Actual Batch COGS {formatINR(summary.actualBatchCogs)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">
            {isHi ? 'लाभ मार्जिन (Profit Margin %)' : 'Profit Margin %'}
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-bold text-[#0F172A] tabular-nums">
              {summary.profitMarginPct.toFixed(1)}%
            </span>
            <span className="inline-flex items-center text-xs font-semibold text-[#10B981]">
              {summary.profitMarginPct >= 0 ? (
                <ArrowUpRight className="h-3.5 w-3.5" />
              ) : (
                <ArrowDownRight className="h-3.5 w-3.5 text-red-600" />
              )}
              {summary.completedBillsCount} bills
            </span>
          </div>
          <div className="mt-1.5 font-mono text-[11px] text-slate-500 tabular-nums">
            Discounts {formatINR(summary.totalDiscounts)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">
            {isHi ? 'अनुमानित शुद्ध लाभ (Net Profit)' : 'Estimated Net Profit (GP − Exp)'}
          </div>
          <div
            className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
              summary.estimatedNetProfit >= 0 ? 'text-[#10B981]' : 'text-red-600'
            }`}
          >
            {summary.estimatedNetProfit < 0 ? '-' : ''}
            {formatINR(Math.abs(summary.estimatedNetProfit))}
          </div>
          <div className="mt-1.5 font-mono text-[11px] text-slate-500 tabular-nums">
            Total Expenses {formatINR(summary.totalExpenses)}
          </div>
        </div>
      </div>

      {/* Strict Formula Integrity Transparency Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>
            <strong className="text-[#0F172A]">Strict Accounting:</strong> Gross Profit = Net Sales
            (excl. GST) − Actual Batch COGS · Net Profit = Gross Profit − Expenses.
          </span>
        </div>
        <span className="font-mono text-[11px] text-slate-500 tabular-nums">
          Unsold Stock Value ({formatINR(summary.unsoldInventoryCostValue)}) excluded from profit
        </span>
      </div>

      {/* AI Business Insights Card (Online Gemini ai-proxy + Deterministic Local Fallback) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB]">
                <Sparkles className="h-4 w-4" />
              </div>
              <h3 className="font-display text-base font-bold text-[#0F172A]">
                {isHi
                  ? 'AI बिज़नेस इनसाइट्स: स्मार्ट रीऑर्डर और डेड-स्टॉक अलर्ट'
                  : 'AI Business Insights: Smart Reorder & Dead-Stock Advisor'}
              </h3>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              {aiResult?.data.summary ?? deterministicInsights.summary}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {typeof navigator !== 'undefined' && !navigator.onLine && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#F59E0B]">
                <WifiOff className="h-3.5 w-3.5" />
                Offline Local Engine
              </span>
            )}
            <button
              type="button"
              disabled={aiLoading}
              onClick={() => void handleRunAiInsights()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50 whitespace-nowrap"
            >
              {aiLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              <span>{isHi ? 'AI सलाह अपडेट करें' : 'Refresh AI Insights'}</span>
            </button>
          </div>
        </div>

        {aiNotice && (
          <div className="mt-3 rounded-xl bg-blue-50 px-3.5 py-2 text-xs font-medium text-[#1D4ED8]">
            {aiNotice}
            {aiResult?.quota &&
              ` · ${aiResult.quota.remaining}/${aiResult.quota.limit} AI insights left today`}
          </div>
        )}

        <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Smart Reorder Predictions */}
          <div>
            <div className="flex items-center justify-between">
              <h4 className="flex items-center gap-1.5 text-sm font-bold text-[#0F172A]">
                <PackageCheck className="h-4 w-4 text-[#2563EB]" />
                {isHi ? 'स्मार्ट रीऑर्डर सुझाव' : 'Smart Reorder Predictions'}
              </h4>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {(aiResult?.data.reorder_alerts.length ?? deterministicInsights.reorder_alerts.length)}{' '}
                alerts
              </span>
            </div>

            {deterministicInsights.reorder_alerts.length === 0 &&
            (!aiResult || aiResult.data.reorder_alerts.length === 0) ? (
              <p className="mt-2.5 rounded-xl bg-slate-50 px-3.5 py-4 text-xs text-slate-500">
                {isHi
                  ? 'सभी सक्रिय प्रोडक्ट्स में पर्याप्त स्टॉक कवर उपलब्ध है।'
                  : 'All active SKUs currently have sufficient stock coverage.'}
              </p>
            ) : (
              <ul className="mt-2.5 divide-y divide-slate-100 rounded-xl border border-slate-100 bg-slate-50/50 px-3.5">
                {aiResult && aiResult.data.reorder_alerts.length > 0
                  ? aiResult.data.reorder_alerts.slice(0, 6).map((item, idx) => (
                      <li key={`ai-reorder-${idx}`} className="py-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#0F172A]">
                            {item.product_name}
                          </span>
                          <span className="font-mono text-xs font-bold text-[#2563EB] tabular-nums">
                            Order +{item.recommended_qty}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-600">{item.reason}</p>
                      </li>
                    ))
                  : deterministicInsights.reorder_alerts.slice(0, 6).map((item) => (
                      <li key={item.product_id} className="py-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#0F172A]">
                            {item.product_name}
                          </span>
                          <span
                            className={`font-mono text-xs font-bold tabular-nums ${
                              item.urgency === 'critical' ? 'text-red-600' : 'text-[#2563EB]'
                            }`}
                          >
                            Order +{item.recommended_qty} {item.unit}
                          </span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500">
                          <span>Stock: {item.current_stock}</span>
                          <span>·</span>
                          <span>Velocity: {item.avg_daily_sales}/day</span>
                          <span>·</span>
                          <span>{item.reason}</span>
                        </div>
                      </li>
                    ))}
              </ul>
            )}
          </div>

          {/* Dead-Stock Alerts (60+ days unsold) */}
          <div>
            <div className="flex items-center justify-between">
              <h4 className="flex items-center gap-1.5 text-sm font-bold text-[#0F172A]">
                <AlertTriangle className="h-4 w-4 text-[#F59E0B]" />
                {isHi ? 'डेड-स्टॉक अलर्ट (60+ दिन बिना बिके)' : 'Dead-Stock Alerts (60+ Days Unsold)'}
              </h4>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {(aiResult?.data.dead_stock_alerts.length ??
                  deterministicInsights.dead_stock_alerts.length)}{' '}
                items
              </span>
            </div>

            {deterministicInsights.dead_stock_alerts.length === 0 &&
            (!aiResult || aiResult.data.dead_stock_alerts.length === 0) ? (
              <p className="mt-2.5 rounded-xl bg-slate-50 px-3.5 py-4 text-xs text-slate-500">
                {isHi
                  ? '60+ दिनों से रुका हुआ कोई डेड-स्टॉक नहीं मिला।'
                  : 'No dead stock unsold for 60+ days detected.'}
              </p>
            ) : (
              <ul className="mt-2.5 divide-y divide-slate-100 rounded-xl border border-slate-100 bg-slate-50/50 px-3.5">
                {aiResult && aiResult.data.dead_stock_alerts.length > 0
                  ? aiResult.data.dead_stock_alerts.slice(0, 6).map((item, idx) => (
                      <li key={`ai-dead-${idx}`} className="py-2.5">
                        <div className="text-xs font-bold text-[#0F172A]">{item.product_name}</div>
                        <p className="mt-0.5 text-xs text-slate-600">{item.action_tip}</p>
                      </li>
                    ))
                  : deterministicInsights.dead_stock_alerts.slice(0, 6).map((item) => (
                      <li key={item.product_id} className="py-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#0F172A]">
                            {item.product_name}
                          </span>
                          <span className="font-mono text-xs font-bold text-[#F59E0B] tabular-nums">
                            Suggest {item.suggested_discount_pct}% OFF
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-600">{item.action_tip}</div>
                      </li>
                    ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* 6 Interactive Recharts Analytics Cards */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* 1. Daily Sales */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="font-display text-sm font-bold text-[#0F172A]">
            {isHi ? '1. दैनिक बिक्री (Daily Sales)' : '1. Daily Sales (Net Revenue vs Total Billed)'}
          </h3>
          <div className="mt-4 h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={analytics.dailySales}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{fontSize: 11, fill: '#64748B'}} />
                <YAxis tick={{fontSize: 11, fill: '#64748B'}} />
                <Tooltip formatter={(val) => formatINR(Number(val ?? 0))} />
                <Legend wrapperStyle={{fontSize: 11}} />
                <Area
                  type="monotone"
                  dataKey="totalBilled"
                  name="Total Billed (Incl. GST)"
                  stroke="#94A3B8"
                  fill="#E2E8F0"
                  fillOpacity={0.4}
                />
                <Area
                  type="monotone"
                  dataKey="netRevenue"
                  name="Net Revenue (Excl. GST)"
                  stroke="#2563EB"
                  fill="#2563EB"
                  fillOpacity={0.18}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* 2. Profit Trend */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="font-display text-sm font-bold text-[#0F172A]">
            {isHi ? '2. लाभ ट्रेंड (Gross vs Net Profit)' : '2. Profit Trend (Gross vs Estimated Net)'}
          </h3>
          <div className="mt-4 h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={analytics.profitTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{fontSize: 11, fill: '#64748B'}} />
                <YAxis tick={{fontSize: 11, fill: '#64748B'}} />
                <Tooltip formatter={(val) => formatINR(Number(val ?? 0))} />
                <Legend wrapperStyle={{fontSize: 11}} />
                <Line
                  type="monotone"
                  dataKey="grossProfit"
                  name="Gross Profit"
                  stroke="#10B981"
                  strokeWidth={2.5}
                  dot={{r: 3}}
                />
                <Line
                  type="monotone"
                  dataKey="netProfit"
                  name="Estimated Net Profit"
                  stroke="#2563EB"
                  strokeWidth={2}
                  dot={{r: 3}}
                />
                <Line
                  type="monotone"
                  dataKey="expenses"
                  name="Expenses"
                  stroke="#F59E0B"
                  strokeDasharray="4 4"
                  strokeWidth={1.5}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* 3. Monthly Revenue */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="font-display text-sm font-bold text-[#0F172A]">
            {isHi ? '3. मासिक राजस्व (Monthly Revenue)' : '3. Monthly Revenue & Gross Profit'}
          </h3>
          <div className="mt-4 h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.monthlyRevenue}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{fontSize: 11, fill: '#64748B'}} />
                <YAxis tick={{fontSize: 11, fill: '#64748B'}} />
                <Tooltip formatter={(val) => formatINR(Number(val ?? 0))} />
                <Legend wrapperStyle={{fontSize: 11}} />
                <Bar dataKey="netRevenue" name="Net Revenue" fill="#2563EB" radius={[6, 6, 0, 0]} />
                <Bar dataKey="grossProfit" name="Gross Profit" fill="#10B981" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* 4. Purchase vs Sales Comparison */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="font-display text-sm font-bold text-[#0F172A]">
            {isHi ? '4. खरीद बनाम बिक्री तुलना' : '4. Purchase vs Sales Comparison'}
          </h3>
          <div className="mt-4 h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.purchaseVsSales}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{fontSize: 11, fill: '#64748B'}} />
                <YAxis tick={{fontSize: 11, fill: '#64748B'}} />
                <Tooltip formatter={(val) => formatINR(Number(val ?? 0))} />
                <Legend wrapperStyle={{fontSize: 11}} />
                <Bar dataKey="sales" name="Sales" fill="#10B981" radius={[6, 6, 0, 0]} />
                <Bar dataKey="purchases" name="Purchases" fill="#F59E0B" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* 5. Top Selling Products */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="font-display text-sm font-bold text-[#0F172A]">
            {isHi ? '5. सर्वाधिक बिकने वाले प्रोडक्ट्स' : '5. Top Selling Products (Net Revenue & Profit)'}
          </h3>
          <div className="mt-4 h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={analytics.topProducts.slice(0, 6)}
                layout="vertical"
                margin={{left: 16}}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis type="number" tick={{fontSize: 11, fill: '#64748B'}} />
                <YAxis
                  dataKey="name"
                  type="category"
                  width={120}
                  tick={{fontSize: 11, fill: '#0F172A'}}
                />
                <Tooltip formatter={(val) => formatINR(Number(val ?? 0))} />
                <Legend wrapperStyle={{fontSize: 11}} />
                <Bar dataKey="netRevenue" name="Net Revenue" fill="#2563EB" radius={[0, 4, 4, 0]} />
                <Bar dataKey="grossProfit" name="Gross Profit" fill="#10B981" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* 6. Category Sales */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="font-display text-sm font-bold text-[#0F172A]">
            {isHi ? '6. कैटेगरी के अनुसार बिक्री' : '6. Category Sales Breakdown'}
          </h3>
          {analytics.categorySales.length === 0 ? (
            <div className="flex h-[260px] items-center justify-center text-xs text-slate-500">
              No category sales in selected period.
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
              <div className="h-[230px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={analytics.categorySales}
                      dataKey="netRevenue"
                      nameKey="category"
                      innerRadius={48}
                      outerRadius={82}
                      paddingAngle={2}
                    >
                      {analytics.categorySales.map((entry, idx) => (
                        <Cell
                          key={entry.category}
                          fill={CHART_COLORS[idx % CHART_COLORS.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip formatter={(val) => formatINR(Number(val ?? 0))} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="space-y-2 text-xs">
                {analytics.categorySales.slice(0, 6).map((cat, idx) => (
                  <li key={cat.category} className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{backgroundColor: CHART_COLORS[idx % CHART_COLORS.length]}}
                      />
                      <span className="truncate font-medium text-[#0F172A]">{cat.category}</span>
                    </span>
                    <span className="font-mono font-bold text-slate-700 tabular-nums">
                      {formatINR(cat.netRevenue)} ({cat.sharePct.toFixed(0)}%)
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>

      {/* Product-wise Profit Margin Breakdown Table */}
      {analytics.topProducts.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
            <h3 className="font-display text-sm font-bold text-[#0F172A]">
              {isHi ? 'प्रोडक्ट-वार वास्तविक मुनाफा' : 'Product-Wise Realized Gross Profit'}
            </h3>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {analytics.topProducts.length} SKUs sold
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                  <th className="px-5 py-2.5">Product</th>
                  <th className="px-3 py-2.5 text-right">Qty Sold</th>
                  <th className="px-3 py-2.5 text-right">Net Revenue</th>
                  <th className="px-3 py-2.5 text-right">Batch COGS</th>
                  <th className="px-3 py-2.5 text-right">Gross Profit</th>
                  <th className="px-5 py-2.5 text-right">Margin %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {analytics.topProducts.slice(0, 12).map((row) => (
                  <tr key={row.product_id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3">
                      <div className="font-semibold text-[#0F172A]">{row.name}</div>
                      <div className="text-[11px] text-slate-500">{row.category}</div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">{row.qtySold}</td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {formatINR(row.netRevenue)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-slate-600 tabular-nums">
                      {formatINR(row.batchCogs)}
                    </td>
                    <td
                      className={`px-3 py-3 text-right font-mono font-bold tabular-nums ${
                        row.grossProfit >= 0 ? 'text-[#10B981]' : 'text-red-600'
                      }`}
                    >
                      {formatINR(row.grossProfit)}
                    </td>
                    <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums">
                      <span className="inline-flex items-center gap-0.5">
                        {row.marginPct < 10 && <TrendingDown className="h-3 w-3 text-[#F59E0B]" />}
                        {row.marginPct.toFixed(1)}%
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
