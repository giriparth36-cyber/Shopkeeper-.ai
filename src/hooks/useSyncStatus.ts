import {useLiveQuery} from 'dexie-react-hooks';
import {offlineDb} from '../db/offlineDb';
import {useOnlineStatus} from './useOnlineStatus';

export interface LiveSyncSnapshot {
  isOnline: boolean;
  pendingCount: number;
  syncedCount: number;
  failedCount: number;
  totalCount: number;
  isLoading: boolean;
}

export function useSyncStatus(): LiveSyncSnapshot {
  const isOnline = useOnlineStatus();

  const counts = useLiveQuery(async () => {
    const [pending, synced, failed] = await Promise.all([
      offlineDb.sync_queue.where('status').equals('pending').count(),
      offlineDb.sync_queue.where('status').equals('synced').count(),
      offlineDb.sync_queue.where('status').equals('failed').count(),
    ]);
    return {
      pendingCount: pending,
      syncedCount: synced,
      failedCount: failed,
      totalCount: pending + synced + failed,
    };
  }, []);

  return {
    isOnline,
    pendingCount: counts?.pendingCount ?? 0,
    syncedCount: counts?.syncedCount ?? 0,
    failedCount: counts?.failedCount ?? 0,
    totalCount: counts?.totalCount ?? 0,
    isLoading: counts === undefined,
  };
}
