import React, {useState} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Cloud,
  CloudOff,
  Copy,
  Database,
  LogIn,
  RefreshCw,
  ShieldCheck,
  Wifi,
} from 'lucide-react';
import schemaSqlRaw from '../../../supabase_schema.sql?raw';
import {offlineDb} from '../../db/offlineDb';
import type {AuthState} from '../../hooks/useAuth';
import type {LiveSyncSnapshot} from '../../hooks/useSyncStatus';
import type {Language} from '../../i18n';
import {getCloudConfigStatus} from '../../lib/supabase';
import {retrySingleSyncItem, syncPendingQueue, type SyncRunResult} from '../../lib/syncEngine';

interface CloudSyncPanelProps {
  auth: AuthState;
  syncStatus: LiveSyncSnapshot;
  language: Language;
  onOpenAuth: () => void;
}

export const CloudSyncPanel: React.FC<CloudSyncPanelProps> = ({
  auth,
  syncStatus,
  language,
  onOpenAuth,
}) => {
  const isHi = language === 'hi';
  const cloudConfig = getCloudConfigStatus();

  const [syncing, setSyncing] = useState(false);
  const [retryingId, setRetryingId] = useState<number | null>(null);
  const [lastResult, setLastResult] = useState<SyncRunResult | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);
  const [showSqlPreview, setShowSqlPreview] = useState(false);

  const queueItems = useLiveQuery(
    () => offlineDb.sync_queue.orderBy('created_at').reverse().limit(40).toArray(),
    [],
  );

  const handleSyncNow = async () => {
    setSyncing(true);
    try {
      const result = await syncPendingQueue();
      setLastResult(result);
    } finally {
      setSyncing(false);
    }
  };

  const handleRetryItem = async (id: number) => {
    setRetryingId(id);
    try {
      await retrySingleSyncItem(id);
      const result = await syncPendingQueue();
      setLastResult(result);
    } finally {
      setRetryingId(null);
    }
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(schemaSqlRaw);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 2500);
    } catch {
      setShowSqlPreview(true);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Connection & Sync Now Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {cloudConfig.isCloudEnabled ? (
                <Cloud className="h-5 w-5 text-[#2563EB]" />
              ) : (
                <CloudOff className="h-5 w-5 text-[#F59E0B]" />
              )}
              <h3 className="font-display text-base font-bold text-[#0F172A]">
                {isHi ? 'क्लाउड सिंक और कनेक्शन स्टेटस' : 'Cloud Sync & Connection Status'}
              </h3>
            </div>
            <p className="mt-1 text-sm text-slate-600">
              {cloudConfig.isCloudEnabled
                ? isHi
                  ? `Supabase प्रोजेक्ट जुड़ा है (${cloudConfig.projectHost ?? 'Cloud'})।`
                  : `Connected to Supabase project (${cloudConfig.projectHost ?? 'Cloud'}).`
                : isHi
                  ? 'ऑफ़लाइन-ओनली लोकल-फर्स्ट मोड चालू है। Supabase जोड़ने पर क्लाउड बैकअप शुरू हो जाएगा।'
                  : 'Running in Offline-Only Local-First mode. Add Supabase keys anytime to enable encrypted cloud sync.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {cloudConfig.isCloudEnabled && !auth.user && (
              <button
                type="button"
                onClick={onOpenAuth}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-[#0F172A] hover:bg-slate-50 whitespace-nowrap"
              >
                <LogIn className="h-4 w-4 text-[#2563EB]" />
                {isHi ? 'क्लाउड साइन इन' : 'Sign In to Cloud'}
              </button>
            )}
            <button
              type="button"
              disabled={syncing}
              onClick={() => void handleSyncNow()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
              {syncing
                ? isHi
                  ? 'सिंक हो रहा है…'
                  : 'Syncing…'
                : isHi
                  ? 'अभी सिंक करें (Sync Now)'
                  : 'Sync Now'}
            </button>
          </div>
        </div>

        {/* Status Grid */}
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-slate-50 px-4 py-3">
            <div className="text-xs text-slate-500">
              {isHi ? 'इंटरनेट नेटवर्क' : 'Network State'}
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-[#0F172A]">
              {syncStatus.isOnline ? (
                <>
                  <Wifi className="h-4 w-4 text-[#10B981]" />
                  <span>{isHi ? 'ऑनलाइन' : 'Online'}</span>
                </>
              ) : (
                <>
                  <CloudOff className="h-4 w-4 text-[#F59E0B]" />
                  <span>{isHi ? 'ऑफ़लाइन' : 'Offline'}</span>
                </>
              )}
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 px-4 py-3">
            <div className="text-xs text-slate-500">
              {isHi ? 'क्लाउड बैकएंड' : 'Cloud Backend'}
            </div>
            <div className="mt-1 text-sm font-semibold text-[#0F172A]">
              {cloudConfig.isCloudEnabled
                ? auth.user
                  ? auth.user.email
                  : isHi
                    ? 'कॉन्फ़िगर है · लॉगिन बाकी'
                    : 'Configured · Sign In Needed'
                : isHi
                  ? 'ऑफ़लाइन-ओनली (IndexedDB)'
                  : 'Offline-Only (IndexedDB)'}
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 px-4 py-3">
            <div className="text-xs text-slate-500">
              {isHi ? 'सिंक क्यू' : 'Queue Summary'}
            </div>
            <div className="mt-1 flex items-center gap-2 font-mono text-xs font-semibold tabular-nums">
              <span className="text-[#F59E0B]">{syncStatus.pendingCount} pending</span>
              <span className="text-slate-300">·</span>
              <span className="text-[#10B981]">{syncStatus.syncedCount} synced</span>
              <span className="text-slate-300">·</span>
              <span className="text-red-600">{syncStatus.failedCount} failed</span>
            </div>
          </div>
        </div>

        {lastResult && (
          <div
            role="status"
            className={`mt-4 flex items-start gap-2 rounded-xl px-4 py-3 text-xs font-medium ${
              lastResult.failed > 0 || lastResult.mode === 'offline_network'
                ? 'bg-amber-50 text-amber-950'
                : lastResult.mode === 'synced'
                  ? 'bg-emerald-50 text-emerald-950'
                  : 'bg-slate-100 text-slate-800'
            }`}
          >
            {lastResult.mode === 'synced' && lastResult.failed === 0 ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
            )}
            <span>{lastResult.message}</span>
          </div>
        )}
      </section>

      {/* 2. Pending / Failed Sync Queue Inspector with Retry & Error View */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold text-[#0F172A]">
              {isHi ? 'पेंडिंग सिंक क्यू और एरर व्यू' : 'Sync Queue & Error Inspector'}
            </h3>
            <p className="mt-0.5 text-xs text-slate-600">
              {isHi
                ? 'डेमो रिकॉर्ड (is_demo: true) कभी भी क्लाउड में सिंक नहीं होते।'
                : 'Every real mutation carries an idempotent UUID client_tx_id. Demo records stay local-only.'}
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            {queueItems?.length ?? 0} entries
          </span>
        </div>

        {queueItems === undefined ? (
          <div className="mt-4 h-28 animate-pulse rounded-xl bg-slate-100" />
        ) : queueItems.length === 0 ? (
          <div className="mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 px-6 py-8 text-center">
            <Database className="h-7 w-7 text-slate-300" />
            <p className="mt-2 text-sm font-medium text-[#0F172A]">
              {isHi ? 'सिंक क्यू खाली है' : 'No queued items yet'}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {isHi
                ? 'स्टोर प्रोफ़ाइल सेव करने या बिक्री होने पर एंट्री यहाँ दिखेगी।'
                : 'Save your store profile or record sales to see idempotent sync transactions here.'}
            </p>
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="py-2.5 pr-4">{isHi ? 'एंटिटी / TX ID' : 'Entity / client_tx_id'}</th>
                  <th className="py-2.5 px-3">{isHi ? 'स्टेटस' : 'Status'}</th>
                  <th className="py-2.5 px-3">{isHi ? 'विवरण / एरर' : 'Details / Error'}</th>
                  <th className="py-2.5 pl-3 text-right">{isHi ? 'एक्शन' : 'Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {queueItems.map((item) => (
                  <tr key={item.client_tx_id} className="align-top hover:bg-slate-50/70">
                    <td className="py-3 pr-4">
                      <div className="text-xs font-semibold text-[#0F172A]">
                        {item.entity_type} · {item.action}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                        {item.client_tx_id.slice(0, 18)}…
                      </div>
                      {item.is_demo && (
                        <div className="mt-0.5 text-[11px] font-medium text-[#F59E0B]">
                          Demo Only · Not Pushed to Cloud
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      {item.status === 'synced' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#10B981]">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Synced
                        </span>
                      ) : item.status === 'failed' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-600">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          Failed ({item.retry_count ?? 1}x)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#F59E0B]">
                          <Clock className="h-3.5 w-3.5" />
                          Pending
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600 max-w-xs">
                      {item.error_message ? (
                        <span className="text-red-700">{item.error_message}</span>
                      ) : (
                        <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {new Date(item.created_at).toLocaleString()}
                        </span>
                      )}
                    </td>
                    <td className="py-3 pl-3 text-right whitespace-nowrap">
                      {item.id !== undefined && item.status !== 'synced' && !item.is_demo ? (
                        <button
                          type="button"
                          disabled={retryingId === item.id || syncing}
                          onClick={() => void handleRetryItem(item.id!)}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-[#0F172A] hover:bg-slate-100 disabled:opacity-50"
                        >
                          <RefreshCw
                            className={`h-3 w-3 ${retryingId === item.id ? 'animate-spin' : ''}`}
                          />
                          {isHi ? 'रीट्राई' : 'Retry'}
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 3. Copyable supabase_schema.sql Setup Guide */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-[#10B981]" />
              <h3 className="font-display text-base font-bold text-[#0F172A]">
                {isHi
                  ? 'Supabase डेटाबेस और सुरक्षा सेटअप गाइड'
                  : 'Supabase Schema & Enterprise Security Setup Guide'}
              </h3>
            </div>
            <p className="mt-1 text-sm text-slate-600">
              {isHi
                ? '17 नॉर्मलाइज़्ड टेबल्स, Row Level Security (RLS), टैम्पर-प्रूफ ऑडिट लॉग्स और सर्वर-साइड process_offline_sale RPC के लिए।'
                : 'Deploys all 17 normalized tables, RLS on every table, tamper-proof delete blocks, and the atomic server-side process_offline_sale RPC.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopySql()}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
            >
              {copiedSql ? (
                <>
                  <Check className="h-4 w-4 text-[#10B981]" />
                  {isHi ? 'SQL कॉपी हो गया!' : 'Copied supabase_schema.sql'}
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  {isHi ? 'पूरा supabase_schema.sql कॉपी करें' : 'Copy supabase_schema.sql'}
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowSqlPreview((prev) => !prev)}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-50 whitespace-nowrap"
            >
              {showSqlPreview ? (
                <>
                  <ChevronUp className="h-4 w-4" />
                  {isHi ? 'SQL छुपाएं' : 'Hide SQL'}
                </>
              ) : (
                <>
                  <ChevronDown className="h-4 w-4" />
                  {isHi ? 'SQL देखें' : 'Preview SQL'}
                </>
              )}
            </button>
          </div>
        </div>

        <ol className="mt-4 space-y-2.5 text-xs leading-relaxed text-slate-700">
          <li className="flex items-start gap-2.5">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-50 font-mono text-[11px] font-bold text-[#2563EB]">
              1
            </span>
            <span>
              Create a free Supabase project, open <strong>SQL Editor</strong>, paste the copied{' '}
              <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">
                supabase_schema.sql
              </code>{' '}
              and click <strong>Run</strong>.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-50 font-mono text-[11px] font-bold text-[#2563EB]">
              2
            </span>
            <span>
              In your app environment variables, set{' '}
              <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">
                VITE_SUPABASE_URL
              </code>{' '}
              and{' '}
              <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">
                VITE_SUPABASE_ANON_KEY
              </code>{' '}
              (public anon key only).
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-50 font-mono text-[11px] font-bold text-[#2563EB]">
              3
            </span>
            <span>
              Optional bot protection: enable Cloudflare Turnstile in Supabase Auth settings and set{' '}
              <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">
                VITE_TURNSTILE_SITE_KEY
              </code>
              .
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-50 font-mono text-[11px] font-bold text-[#F59E0B]">
              !
            </span>
            <span>
              <strong>Security Rule:</strong> Never expose{' '}
              <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">
                SUPABASE_SERVICE_ROLE_KEY
              </code>{' '}
              or{' '}
              <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">
                GEMINI_API_KEY
              </code>{' '}
              in any <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">VITE_*</code> variable.
            </span>
          </li>
        </ol>

        {showSqlPreview && (
          <pre className="mt-4 max-h-80 overflow-auto rounded-xl border border-slate-200 bg-slate-950 p-4 font-mono text-[11px] leading-relaxed text-slate-100">
            <code>{schemaSqlRaw}</code>
          </pre>
        )}
      </section>
    </div>
  );
};
