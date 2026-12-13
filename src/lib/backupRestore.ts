import {
  ALL_OFFLINE_TABLES,
  offlineDb,
  recordAuditLog,
  type OfflineTableName,
  type TeamRole,
} from '../db/offlineDb';

const MAX_BACKUP_FILE_BYTES = 20 * 1024 * 1024;
const ALLOWED_TABLE_SET = new Set<string>(ALL_OFFLINE_TABLES);
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export interface StockSmartBackupEnvelope {
  app: 'StockSmart AI';
  schema_version: number;
  exported_at: string;
  table_counts: Record<string, number>;
  tables: Record<string, Array<Record<string, unknown>>>;
}

const REQUIRED_TABLE_KEY: Partial<Record<OfflineTableName, string>> = {
  businesses: 'business_id',
  products: 'product_id',
  product_batches: 'batch_id',
  suppliers: 'supplier_id',
  purchases: 'purchase_id',
  customers: 'customer_id',
  sales: 'sale_id',
  sale_items: 'sale_item_id',
  payments: 'payment_id',
  expenses: 'expense_id',
  stock_movements: 'movement_id',
  product_returns: 'return_id',
  sync_queue: 'client_tx_id',
  pending_ocr_bills: 'ocr_id',
  team_members: 'member_id',
  audit_logs: 'log_id',
};

function sanitizeRecordObject(input: unknown): Record<string, unknown> | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return null;
  }
  const clean: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(key)) continue;
    if (val !== undefined && typeof val !== 'function') {
      clean[key] = val;
    }
  }
  return clean;
}

export async function exportFullDexieBackup(): Promise<{
  fileName: string;
  totalRecords: number;
}> {
  const tables: Record<string, Array<Record<string, unknown>>> = {};
  const tableCounts: Record<string, number> = {};
  let totalRecords = 0;

  for (const tableName of ALL_OFFLINE_TABLES) {
    const rows = (await offlineDb.table(tableName).toArray()) as Array<Record<string, unknown>>;
    tables[tableName] = rows;
    tableCounts[tableName] = rows.length;
    totalRecords += rows.length;
  }

  const envelope: StockSmartBackupEnvelope = {
    app: 'StockSmart AI',
    schema_version: 3,
    exported_at: new Date().toISOString(),
    table_counts: tableCounts,
    tables,
  };

  const json = JSON.stringify(envelope, null, 2);
  const blob = new Blob([json], {type: 'application/json;charset=utf-8;'});
  const stamp = new Date().toISOString().slice(0, 10);
  const fileName = `stocksmart-backup-${stamp}.json`;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return {fileName, totalRecords};
}

export interface ValidatedBackupPreview {
  exportedAt: string;
  schemaVersion: number;
  totalRecords: number;
  tableCounts: Record<string, number>;
  sanitizedTables: Record<OfflineTableName, Array<Record<string, unknown>>>;
}

/**
 * Strictly validates an uploaded .json backup file before allowing any IndexedDB mutation.
 */
export async function validateBackupJsonFile(file: File): Promise<ValidatedBackupPreview> {
  if (!file.name.toLowerCase().endsWith('.json')) {
    throw new Error('Please choose a valid .json StockSmart AI backup file.');
  }
  if (file.size > MAX_BACKUP_FILE_BYTES) {
    throw new Error('Backup file exceeds the 20MB safety limit.');
  }

  const text = await file.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Invalid JSON syntax. This file cannot be restored.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Backup file root must be a JSON object.');
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.app !== 'StockSmart AI') {
    throw new Error('Unrecognized backup format. Expected a StockSmart AI backup export.');
  }

  const schemaVersion = Number(obj.schema_version);
  if (!Number.isInteger(schemaVersion) || schemaVersion < 1 || schemaVersion > 3) {
    throw new Error(`Unsupported backup schema version (${String(obj.schema_version)}).`);
  }

  if (!obj.tables || typeof obj.tables !== 'object' || Array.isArray(obj.tables)) {
    throw new Error('Backup file is missing the "tables" dictionary.');
  }

  const rawTables = obj.tables as Record<string, unknown>;
  const sanitizedTables = {} as Record<OfflineTableName, Array<Record<string, unknown>>>;
  const tableCounts: Record<string, number> = {};
  let totalRecords = 0;

  for (const tableName of ALL_OFFLINE_TABLES) {
    const rawList = rawTables[tableName];
    if (rawList === undefined) {
      sanitizedTables[tableName] = [];
      tableCounts[tableName] = 0;
      continue;
    }

    if (!Array.isArray(rawList)) {
      throw new Error(`Invalid backup data for table "${tableName}": expected an array.`);
    }

    const reqKey = REQUIRED_TABLE_KEY[tableName];
    const cleanList: Array<Record<string, unknown>> = [];

    for (let i = 0; i < rawList.length; i++) {
      const cleanObj = sanitizeRecordObject(rawList[i]);
      if (!cleanObj) {
        throw new Error(`Corrupt record at ${tableName}[${i}].`);
      }
      if (reqKey && (typeof cleanObj[reqKey] !== 'string' || !String(cleanObj[reqKey]).trim())) {
        throw new Error(
          `Schema validation failed at ${tableName}[${i}]: missing required key "${reqKey}".`,
        );
      }
      // Strip auto-increment primary key 'id' so Dexie assigns fresh clean IDs atomically
      delete cleanObj.id;
      cleanList.push(cleanObj);
    }

    sanitizedTables[tableName] = cleanList;
    tableCounts[tableName] = cleanList.length;
    totalRecords += cleanList.length;
  }

  // Warn / reject if unknown non-allowlisted tables are suspiciously injected without any valid tables
  const rawKeys = Object.keys(rawTables);
  const unknownKeys = rawKeys.filter((k) => !ALLOWED_TABLE_SET.has(k));
  if (unknownKeys.length > 0 && totalRecords === 0) {
    throw new Error(`Backup contains unrecognized tables: ${unknownKeys.join(', ')}.`);
  }

  return {
    exportedAt: typeof obj.exported_at === 'string' ? obj.exported_at : 'Unknown',
    schemaVersion,
    totalRecords,
    tableCounts,
    sanitizedTables,
  };
}

/**
 * Atomically replaces all Dexie tables with the schema-validated backup payload.
 */
export async function restoreValidatedBackup(params: {
  preview: ValidatedBackupPreview;
  actorName: string;
  actorRole: TeamRole;
}): Promise<number> {
  const dexieTables = ALL_OFFLINE_TABLES.map((name) => offlineDb.table(name));

  await offlineDb.transaction('rw', dexieTables, async () => {
    for (const tableName of ALL_OFFLINE_TABLES) {
      await offlineDb.table(tableName).clear();
      const rows = params.preview.sanitizedTables[tableName];
      if (rows.length > 0) {
        await offlineDb.table(tableName).bulkAdd(rows);
      }
    }
  });

  await recordAuditLog({
    actor_name: params.actorName,
    actor_role: params.actorRole,
    action: 'JSON_BACKUP_RESTORE',
    entity_type: 'businesses',
    summary: `Restored full local JSON backup (${params.preview.totalRecords} records, schema v${params.preview.schemaVersion})`,
    is_demo: false,
  });

  return params.preview.totalRecords;
}
