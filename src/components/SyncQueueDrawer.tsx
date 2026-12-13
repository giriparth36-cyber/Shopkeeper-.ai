import React, {useState} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CloudOff,
  Database,
  Plus,
  RefreshCw,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import {enqueueSyncMutation, isSupabaseConfigured, offlineDb} from '../db/offlineDb';
import type {LiveSyncSnapshot} from '../hooks/useSyncStatus';
import type {TranslationDictionary} from '../i18n';
import {syncPendingQueue} from '../lib/syncEngine';

interface SyncQueueDrawerProps {
  open: boolean;
  onClose: () => void;
  syncStatus: LiveSyncSnapshot;
  t: TranslationDictionary;
}

export const SyncQueueDrawer: React.FC<SyncQueueDrawerProps> = ({
  open,
  onClose,
  syncStatus,
  t,
}) => {
  const [busy, setBusy] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const queueItems = useLiveQuery(
    () => offlineDb.sync_queue.orderBy('created_at').reverse().limit(30).toArray(),
    [],
  );

  if (!open) return null;

  const supabaseReady = isSupabaseConfigured();

  const handleSyncNow = async () => {
    setBusy(true);
    setSyncMessage(null);
    try {
      const result = await syncPendingQueue();
      setSyncMessage(result.message);
    } finally {
      setBusy(false);
    }
  };

  const handleLogTestPing = async () => {
    setBusy(true);
    try {
      await enqueueSyncMutation({
        entity_type: 'audit_logs',
        action: 'create',
        payload: {
          note: 'Local-first offline queue verification entry',
          online_at_capture: navigator.onLine,
        },
        is_demo: true,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleClearSynced = async () => {
    setBusy(true);
    try {
      const synced = await offlineDb.sync_queue.where('status').equals('synced').toArray();
      const ids = synced.map((item) => item.id).filter((id): id is number => typeof id === 'number');
      if (ids.length > 0) {
        await offlineDb.sync_queue.bulkDelete(ids);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRetryFailed = async () => {
    setBusy(true);
    try {
      await offlineDb.sync_queue.where('status').equals('failed').modify({status: 'pending'});
      const result = await syncPendingQueue();
      setSyncMessage(result.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#0F172A]/40 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sync-drawer-title"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <h2 id="sync-drawer-title" className="font-display text-lg font-bold text-[#0F172A]">
              {t.sync.drawerTitle}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">{t.sync.drawerSubtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.sync.close}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#0F172A]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Connection & Local-First Summary */}
        <div className="border-b border-slate-200 bg-slate-50 px-5 py-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
            {syncStatus.isOnline ? (
              <Wifi className="h-4 w-4 text-[#10B981]" />
            ) : (
              <CloudOff className="h-4 w-4 text-[#F59E0B]" />
            )}
            <span>{t.sync.localFirstActive}</span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            {supabaseReady ? t.sync.cloudConnected : t.sync.cloudNotConfigured}
          </p>

          <div className="mt-4 grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5">
              <div className="text-xs text-slate-500">{t.sync.pendingCount}</div>
              <div className="mt-0.5 font-mono text-lg font-semibold text-[#F59E0B] tabular-nums">
                {syncStatus.pendingCount}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5">
              <div className="text-xs text-slate-500">{t.sync.syncedCount}</div>
              <div className="mt-0.5 font-mono text-lg font-semibold text-[#10B981] tabular-nums">
                {syncStatus.syncedCount}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5">
              <div className="text-xs text-slate-500">{t.sync.failedCount}</div>
              <div className="mt-0.5 font-mono text-lg font-semibold text-red-600 tabular-nums">
                {syncStatus.failedCount}
              </div>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSyncNow()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
              Sync Now
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleLogTestPing()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-[#0F172A] transition-colors hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              {t.sync.testQueueAction}
            </button>
            {syncStatus.syncedCount > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleClearSynced()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {t.sync.clearSynced}
              </button>
            )}
            {syncStatus.failedCount > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRetryFailed()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 transition-colors hover:bg-amber-100 disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {t.sync.retryFailed}
              </button>
            )}
          </div>

          {syncMessage && (
            <p className="mt-2.5 rounded-lg bg-white px-3 py-2 text-xs text-slate-700 border border-slate-200">
              {syncMessage}
            </p>
          )}
        </div>

        {/* Queue Rows */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {queueItems === undefined ? (
            <div className="space-y-3">
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="h-16 animate-pulse rounded-xl bg-slate-100" />
              ))}
            </div>
          ) : queueItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 px-6 py-12 text-center">
              <Database className="h-8 w-8 text-slate-300" />
              <h3 className="mt-3 font-display text-sm font-semibold text-[#0F172A]">
                {t.sync.emptyQueue}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                {t.sync.emptyQueueDesc}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {queueItems.map((item) => {
                const statusColor =
                  item.status === 'synced'
                    ? 'text-[#10B981]'
                    : item.status === 'failed'
                      ? 'text-red-600'
                      : 'text-[#F59E0B]';
                const statusText =
                  item.status === 'synced'
                    ? t.sync.statusSynced
                    : item.status === 'failed'
                      ? t.sync.statusFailed
                      : t.sync.statusPending;

                return (
                  <li key={item.client_tx_id} className="py-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#0F172A]">
                        {item.entity_type} · {item.action}
                      </span>
                      <span className={`inline-flex items-center gap-1 text-xs font-semibold ${statusColor}`}>
                        {item.status === 'synced' ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : item.status === 'failed' ? (
                          <AlertTriangle className="h-3.5 w-3.5" />
                        ) : (
                          <Clock className="h-3.5 w-3.5" />
                        )}
                        {statusText}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                      <span className="font-mono text-[11px] text-slate-600">
                        {item.client_tx_id.slice(0, 18)}…
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-[11px] tabular-nums">
                        {new Date(item.created_at).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      {item.is_demo && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-slate-500">{t.common.demoDataTag}</span>
                        </>
                      )}
                    </div>
                    {item.error_message && (
                      <p className="mt-1.5 rounded-lg bg-red-50 px-2.5 py-1.5 text-xs text-red-700">
                        {item.error_message}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
