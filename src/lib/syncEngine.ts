import {offlineDb, type SyncQueueRecord} from '../db/offlineDb';
import {isCloudEnabled, supabase} from './supabase';

export interface SyncRunResult {
  mode: 'offline_only' | 'unauthenticated' | 'offline_network' | 'synced';
  processed: number;
  succeeded: number;
  failed: number;
  skippedDemo: number;
  message: string;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

async function pushSingleMutation(item: SyncQueueRecord, activeBusinessId: string): Promise<void> {
  if (!supabase) {
    throw new Error('Supabase client is not configured.');
  }

  const payload = item.payload ?? {};

  // Sales MUST flow through the tamper-proof server-side process_offline_sale RPC
  if (item.entity_type === 'sales' && item.action === 'create') {
    const rawItems = Array.isArray(payload.items) ? payload.items : [];
    const safeItems = rawItems
      .filter(
        (entry): entry is {product_id: string; qty: number} =>
          typeof entry === 'object' &&
          entry !== null &&
          isUuid((entry as Record<string, unknown>).product_id) &&
          typeof (entry as Record<string, unknown>).qty === 'number' &&
          ((entry as Record<string, unknown>).qty as number) > 0,
      )
      .map((entry) => ({
        product_id: entry.product_id,
        qty: entry.qty,
      }));

    if (safeItems.length === 0) {
      throw new Error('Sale payload requires product_id + qty items for atomic RPC sync.');
    }

    const {error} = await supabase.rpc('process_offline_sale', {
      p_business_id: isUuid(payload.business_id) ? payload.business_id : activeBusinessId,
      p_client_tx_id: item.client_tx_id,
      p_customer_id: isUuid(payload.customer_id) ? payload.customer_id : null,
      p_payment_mode: typeof payload.payment_mode === 'string' ? payload.payment_mode : 'cash',
      p_payment_splits: Array.isArray(payload.payment_splits) ? payload.payment_splits : [],
      p_discount: typeof payload.discount_amount === 'number' ? payload.discount_amount : 0,
      p_items: safeItems,
    });

    if (error) {
      throw new Error(error.message);
    }
    return;
  }

  // Business profile creation/update
  if (item.entity_type === 'businesses') {
    if (item.action === 'create') {
      const {error} = await supabase.rpc('create_business_with_owner', {
        p_name: String(payload.name ?? 'My Store'),
        p_owner_name: String(payload.owner_name ?? 'Owner'),
        p_category: String(payload.category ?? 'general'),
        p_phone: payload.phone ? String(payload.phone) : null,
        p_email: payload.email ? String(payload.email) : null,
        p_address: String(payload.address ?? ''),
        p_city: String(payload.city ?? ''),
        p_state: String(payload.state ?? ''),
        p_pincode: payload.pincode ? String(payload.pincode) : null,
        p_gstin: payload.gstin ? String(payload.gstin) : null,
        p_upi_id: payload.upi_id ? String(payload.upi_id) : null,
        p_currency: String(payload.currency ?? 'INR'),
        p_logo_url: payload.logo_data_url ? String(payload.logo_data_url) : null,
        p_enable_batch_expiry:
          typeof payload.enable_batch_expiry === 'boolean' ? payload.enable_batch_expiry : null,
      });
      if (error) throw new Error(error.message);
      return;
    }

    if (isUuid(payload.business_id)) {
      const {error} = await supabase
        .from('businesses')
        .update({
          name: payload.name,
          owner_name: payload.owner_name,
          category: payload.category ?? 'general',
          phone: payload.phone,
          email: payload.email ?? null,
          address: payload.address ?? '',
          city: payload.city ?? '',
          state: payload.state ?? '',
          pincode: payload.pincode ?? null,
          gstin: payload.gstin ?? null,
          upi_id: payload.upi_id ?? null,
          currency: payload.currency ?? 'INR',
          logo_url: payload.logo_data_url ?? null,
          enable_batch_expiry: Boolean(payload.enable_batch_expiry),
          pro_mode: Boolean(payload.pro_mode),
          updated_at: new Date().toISOString(),
        })
        .eq('id', payload.business_id);
      if (error) throw new Error(error.message);
      return;
    }
  }

  // Audit logs append-only insert
  if (item.entity_type === 'audit_logs') {
    const {error} = await supabase.from('audit_logs').insert({
      business_id: activeBusinessId,
      actor_role: 'owner',
      action: String(payload.action ?? 'CLIENT_SYNC_EVENT'),
      entity_type: String(payload.entity_type ?? 'system'),
      metadata: payload,
    });
    if (error) throw new Error(error.message);
    return;
  }

  // Generic tenant-scoped upsert for catalog/customers/suppliers/expenses
  const syncableTables = new Set([
    'products',
    'product_batches',
    'suppliers',
    'customers',
    'expenses',
    'payments',
  ]);
  if (syncableTables.has(item.entity_type)) {
    const record = {...payload, business_id: activeBusinessId};
    delete (record as Record<string, unknown>).id;
    delete (record as Record<string, unknown>).is_demo;
    const {error} = await supabase.from(item.entity_type).upsert(record);
    if (error) throw new Error(error.message);
    return;
  }

  throw new Error(`Unsupported sync entity "${item.entity_type}" in Stage 2.`);
}

export async function syncPendingQueue(): Promise<SyncRunResult> {
  if (!isCloudEnabled || !supabase) {
    return {
      mode: 'offline_only',
      processed: 0,
      succeeded: 0,
      failed: 0,
      skippedDemo: 0,
      message: 'Offline-Only Mode active. Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to sync to the cloud.',
    };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      mode: 'offline_network',
      processed: 0,
      succeeded: 0,
      failed: 0,
      skippedDemo: 0,
      message: 'Device is offline. Changes remain queued safely in IndexedDB.',
    };
  }

  const {
    data: {session},
  } = await supabase.auth.getSession();

  if (!session) {
    return {
      mode: 'unauthenticated',
      processed: 0,
      succeeded: 0,
      failed: 0,
      skippedDemo: 0,
      message: 'Sign in to your cloud account to sync pending local records.',
    };
  }

  const realBiz = (await offlineDb.businesses.toArray()).find((b) => !b.is_demo);
  const activeBusinessId = realBiz?.business_id ?? '';

  const pendingItems = await offlineDb.sync_queue
    .where('status')
    .anyOf(['pending', 'failed'])
    .sortBy('created_at');

  let processed = 0;
  let succeeded = 0;
  let failed = 0;
  let skippedDemo = 0;

  for (const item of pendingItems) {
    // CRITICAL: Never push Demo Mode records to real Supabase cloud accounts!
    if (item.is_demo) {
      skippedDemo += 1;
      continue;
    }

    if (!isUuid(activeBusinessId) && item.entity_type !== 'businesses') {
      if (item.id !== undefined) {
        await offlineDb.sync_queue.update(item.id, {
          status: 'failed',
          retry_count: (item.retry_count ?? 0) + 1,
          error_message: 'Complete Business Onboarding to obtain a valid business UUID before syncing.',
        });
      }
      processed += 1;
      failed += 1;
      continue;
    }

    processed += 1;
    try {
      await pushSingleMutation(item, activeBusinessId);
      if (item.id !== undefined) {
        await offlineDb.sync_queue.update(item.id, {
          status: 'synced',
          error_message: undefined,
        });
      }
      succeeded += 1;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Cloud sync failed';
      if (item.id !== undefined) {
        await offlineDb.sync_queue.update(item.id, {
          status: 'failed',
          retry_count: (item.retry_count ?? 0) + 1,
          error_message: msg,
        });
      }
      failed += 1;
    }
  }

  return {
    mode: 'synced',
    processed,
    succeeded,
    failed,
    skippedDemo,
    message:
      processed === 0
        ? skippedDemo > 0
          ? `All real store records are synced (${skippedDemo} demo items kept local-only).`
          : 'All real store records are up to date.'
        : `Synced ${succeeded} of ${processed} items${failed > 0 ? ` (${failed} failed)` : ''}.`,
  };
}

export async function retrySingleSyncItem(id: number): Promise<void> {
  await offlineDb.sync_queue.update(id, {
    status: 'pending',
    error_message: undefined,
  });
  await syncPendingQueue();
}

const LOCAL_KEYS_TO_CLEAR_ON_LOGOUT = [
  'stocksmart_local_user_profile',
  'stocksmart_pro_mode',
  'stocksmart_batch_expiry_override',
  'stocksmart_onboarding_dismissed',
];

/**
 * CRITICAL SHARED-DEVICE SECURITY RULE:
 * Always calls supabase.auth.signOut() AND completely wipes local IndexedDB
 * (offlineDb.delete() + fresh reopen) so shared shop devices stay 100% private.
 */
export async function performSecureDeviceLogout(): Promise<void> {
  if (supabase) {
    try {
      await supabase.auth.signOut();
    } catch {
      // Proceed with local device wipe even if network signOut fails offline
    }
  }

  try {
    offlineDb.close();
    await offlineDb.delete();
    await offlineDb.open();
  } catch (error) {
    // Fallback: attempt direct IndexedDB deletion if Dexie delete encountered a blocked lock
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('StockSmartOfflineDB');
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    });
    await offlineDb.open();
    if (error instanceof Error) {
      console.warn('Re-initialized IndexedDB after logout:', error.message);
    }
  }

  try {
    for (const key of LOCAL_KEYS_TO_CLEAR_ON_LOGOUT) {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore restricted storage contexts
  }
}
