import Dexie, {type EntityTable} from 'dexie';
import type {BusinessCategory} from '../lib/categoryDefaults';

export type SyncStatus = 'pending' | 'synced' | 'failed';
export type SyncAction = 'create' | 'update' | 'delete';
export type SyncEntityType =
  | 'businesses'
  | 'products'
  | 'product_batches'
  | 'suppliers'
  | 'purchases'
  | 'customers'
  | 'sales'
  | 'sale_items'
  | 'payments'
  | 'expenses'
  | 'stock_movements'
  | 'product_returns'
  | 'pending_ocr_bills'
  | 'team_members'
  | 'audit_logs';

export interface BusinessRecord {
  id?: number;
  business_id: string;
  name: string;
  owner_name: string;
  category?: BusinessCategory;
  phone: string;
  email?: string;
  gstin?: string;
  upi_id?: string;
  logo_data_url?: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  currency: 'INR' | 'USD' | 'AED';
  language: 'en' | 'hi';
  pro_mode: boolean;
  enable_batch_expiry?: boolean;
  onboarding_completed?: boolean;
  created_at: string;
  updated_at: string;
  is_demo?: boolean;
}

export interface ProductRecord {
  id?: number;
  product_id: string;
  business_id: string;
  sku: string;
  barcode?: string;
  name: string;
  name_hi?: string;
  brand?: string;
  category: string;
  unit: string;
  purchase_price: number;
  selling_price: number;
  wholesale_price?: number;
  mrp: number;
  gst_rate: number;
  hsn_code?: string;
  supplier_id?: string;
  mfg_date?: string;
  expiry_date?: string;
  image_data_url?: string;
  description?: string;
  is_loose_item?: boolean;
  stock_qty: number;
  min_stock_alert: number;
  updated_at: string;
  is_demo?: boolean;
}

export interface ProductBatchRecord {
  id?: number;
  batch_id: string;
  product_id: string;
  product_name: string;
  batch_number: string;
  mfg_date?: string;
  expiry_date: string;
  initial_qty?: number;
  qty_available: number;
  purchase_price: number;
  mrp: number;
  created_at: string;
  is_demo?: boolean;
}

export interface SupplierRecord {
  id?: number;
  supplier_id: string;
  name: string;
  contact_person?: string;
  phone: string;
  gstin?: string;
  address?: string;
  city?: string;
  opening_balance?: number;
  balance_payable: number;
  created_at: string;
  is_demo?: boolean;
}

export interface PurchaseLineSnapshot {
  product_id: string;
  product_name: string;
  qty: number;
  purchase_price: number;
  discount_amount: number;
  gst_rate: number;
  batch_number?: string;
  mfg_date?: string;
  expiry_date?: string;
  line_total: number;
}

export interface PurchaseRecord {
  id?: number;
  purchase_id: string;
  supplier_id: string;
  supplier_name: string;
  invoice_number: string;
  invoice_date: string;
  subtotal: number;
  discount_amount?: number;
  gst_amount: number;
  total_amount: number;
  paid_amount?: number;
  payment_status: 'paid' | 'partial' | 'unpaid';
  source?: 'manual' | 'ai_ocr';
  notes?: string;
  items?: PurchaseLineSnapshot[];
  created_at: string;
  is_demo?: boolean;
}

export interface CustomerRecord {
  id?: number;
  customer_id: string;
  name: string;
  phone: string;
  address?: string;
  khata_balance: number;
  credit_limit?: number;
  last_tx_at?: string;
  created_at: string;
  is_demo?: boolean;
}

export interface PaymentSplitEntry {
  mode: 'cash' | 'upi' | 'card' | 'khata';
  amount: number;
}

export interface SaleRecord {
  id?: number;
  sale_id: string;
  client_tx_id?: string;
  invoice_number: string;
  customer_id?: string;
  customer_name?: string;
  customer_phone?: string;
  subtotal: number;
  discount_amount: number;
  item_discount_total?: number;
  bill_discount_amount?: number;
  gst_amount: number;
  cgst_amount?: number;
  sgst_amount?: number;
  total_amount: number;
  cost_amount: number;
  profit_amount: number;
  payment_mode: 'cash' | 'upi' | 'card' | 'khata' | 'split';
  payment_splits?: PaymentSplitEntry[];
  status: 'completed' | 'voided';
  created_at: string;
  is_demo?: boolean;
}

export interface SaleItemRecord {
  id?: number;
  sale_item_id: string;
  sale_id: string;
  product_id: string;
  product_name: string;
  unit?: string;
  display_weight?: string;
  batch_id?: string;
  batch_number?: string;
  qty: number;
  unit_price: number;
  cost_price: number;
  discount_amount?: number;
  gst_rate: number;
  gst_amount?: number;
  line_total: number;
  is_demo?: boolean;
}

export interface PaymentRecord {
  id?: number;
  payment_id: string;
  party_type: 'customer' | 'supplier';
  party_id: string;
  party_name: string;
  direction: 'in' | 'out';
  amount: number;
  mode: 'cash' | 'upi' | 'card' | 'bank';
  reference?: string;
  notes?: string;
  created_at: string;
  is_demo?: boolean;
}

export interface ExpenseRecord {
  id?: number;
  expense_id: string;
  category: string;
  description: string;
  amount: number;
  payment_mode: 'cash' | 'upi' | 'bank';
  expense_date: string;
  created_at: string;
  is_demo?: boolean;
}

export interface StockMovementRecord {
  id?: number;
  movement_id: string;
  product_id: string;
  product_name: string;
  batch_id?: string;
  type: 'sale' | 'purchase' | 'adjustment' | 'return' | 'expired' | 'damaged' | 'missing';
  qty_delta: number;
  unit_cost?: number;
  reference_id?: string;
  reason?: string;
  created_at: string;
  is_demo?: boolean;
}

export interface ProductReturnRecord {
  id?: number;
  return_id: string;
  product_id: string;
  product_name: string;
  batch_id?: string;
  invoice_number?: string;
  qty: number;
  condition: 'sellable' | 'damaged' | 'expired';
  restocked: boolean;
  refund_amount: number;
  reason: string;
  created_at: string;
  is_demo?: boolean;
}

export interface SyncQueueRecord {
  id?: number;
  client_tx_id: string;
  entity_type: SyncEntityType;
  action: SyncAction;
  payload: Record<string, unknown>;
  status: SyncStatus;
  retry_count?: number;
  error_message?: string;
  created_at: string;
  is_demo?: boolean;
}

export interface ExtractedOcrBillItem {
  name: string;
  qty: number;
  purchase_price: number;
  gst_percent: number;
  batch_no?: string;
  expiry_date?: string;
}

export interface ExtractedOcrBillPayload {
  supplier: string;
  invoice_no: string;
  invoice_date?: string;
  items: ExtractedOcrBillItem[];
}

export interface PendingOcrBillRecord {
  id?: number;
  ocr_id: string;
  supplier_name?: string;
  invoice_number?: string;
  captured_at: string;
  extracted_items_count: number;
  estimated_total: number;
  image_data_url?: string;
  mime_type?: string;
  file_name?: string;
  extracted_data?: ExtractedOcrBillPayload;
  error_message?: string;
  status: 'queued' | 'processing' | 'parsed' | 'review_needed' | 'imported' | 'failed';
  is_demo?: boolean;
}

export type TeamRole = 'owner' | 'manager' | 'staff';

export interface TeamMemberRecord {
  id?: number;
  member_id: string;
  business_id: string;
  full_name: string;
  email: string;
  phone?: string;
  role: TeamRole;
  status: 'active' | 'invited';
  invited_at: string;
  updated_at: string;
  is_demo?: boolean;
}

export interface AuditLogRecord {
  id?: number;
  log_id: string;
  actor_name: string;
  actor_role: 'owner' | 'manager' | 'staff' | 'cashier';
  action: string;
  entity_type: string;
  entity_id?: string;
  summary: string;
  created_at: string;
  is_demo?: boolean;
}

export function createClientTxId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export class StockSmartOfflineDB extends Dexie {
  businesses!: EntityTable<BusinessRecord, 'id'>;
  products!: EntityTable<ProductRecord, 'id'>;
  product_batches!: EntityTable<ProductBatchRecord, 'id'>;
  suppliers!: EntityTable<SupplierRecord, 'id'>;
  purchases!: EntityTable<PurchaseRecord, 'id'>;
  customers!: EntityTable<CustomerRecord, 'id'>;
  sales!: EntityTable<SaleRecord, 'id'>;
  sale_items!: EntityTable<SaleItemRecord, 'id'>;
  payments!: EntityTable<PaymentRecord, 'id'>;
  expenses!: EntityTable<ExpenseRecord, 'id'>;
  stock_movements!: EntityTable<StockMovementRecord, 'id'>;
  product_returns!: EntityTable<ProductReturnRecord, 'id'>;
  sync_queue!: EntityTable<SyncQueueRecord, 'id'>;
  pending_ocr_bills!: EntityTable<PendingOcrBillRecord, 'id'>;
  team_members!: EntityTable<TeamMemberRecord, 'id'>;
  audit_logs!: EntityTable<AuditLogRecord, 'id'>;

  constructor() {
    super('StockSmartOfflineDB');
    this.version(1).stores({
      businesses: '++id, &business_id, name, updated_at',
      products: '++id, &product_id, business_id, sku, barcode, name, category, stock_qty',
      product_batches: '++id, &batch_id, product_id, batch_number, expiry_date',
      suppliers: '++id, &supplier_id, name, phone',
      purchases: '++id, &purchase_id, supplier_id, invoice_number, invoice_date, payment_status',
      customers: '++id, &customer_id, name, phone, khata_balance',
      sales: '++id, &sale_id, invoice_number, customer_id, payment_mode, status, created_at',
      sale_items: '++id, &sale_item_id, sale_id, product_id, batch_id',
      payments: '++id, &payment_id, party_type, party_id, direction, created_at',
      expenses: '++id, &expense_id, category, expense_date, created_at',
      stock_movements: '++id, &movement_id, product_id, type, created_at',
      sync_queue: '++id, &client_tx_id, entity_type, action, status, created_at',
      pending_ocr_bills: '++id, &ocr_id, status, captured_at',
      audit_logs: '++id, &log_id, actor_role, entity_type, created_at',
    });
    this.version(2).stores({
      businesses: '++id, &business_id, name, updated_at',
      products: '++id, &product_id, business_id, sku, barcode, name, category, stock_qty',
      product_batches: '++id, &batch_id, product_id, batch_number, expiry_date',
      suppliers: '++id, &supplier_id, name, phone',
      purchases: '++id, &purchase_id, supplier_id, invoice_number, invoice_date, payment_status',
      customers: '++id, &customer_id, name, phone, khata_balance',
      sales: '++id, &sale_id, invoice_number, customer_id, payment_mode, status, created_at',
      sale_items: '++id, &sale_item_id, sale_id, product_id, batch_id',
      payments: '++id, &payment_id, party_type, party_id, direction, created_at',
      expenses: '++id, &expense_id, category, expense_date, created_at',
      stock_movements: '++id, &movement_id, product_id, type, created_at',
      product_returns: '++id, &return_id, product_id, condition, created_at',
      sync_queue: '++id, &client_tx_id, entity_type, action, status, created_at',
      pending_ocr_bills: '++id, &ocr_id, status, captured_at',
      audit_logs: '++id, &log_id, actor_role, entity_type, created_at',
    });
    this.version(3).stores({
      businesses: '++id, &business_id, name, updated_at',
      products: '++id, &product_id, business_id, sku, barcode, name, category, stock_qty',
      product_batches: '++id, &batch_id, product_id, batch_number, expiry_date',
      suppliers: '++id, &supplier_id, name, phone',
      purchases: '++id, &purchase_id, supplier_id, invoice_number, invoice_date, payment_status',
      customers: '++id, &customer_id, name, phone, khata_balance',
      sales: '++id, &sale_id, invoice_number, customer_id, payment_mode, status, created_at',
      sale_items: '++id, &sale_item_id, sale_id, product_id, batch_id',
      payments: '++id, &payment_id, party_type, party_id, direction, created_at',
      expenses: '++id, &expense_id, category, expense_date, created_at',
      stock_movements: '++id, &movement_id, product_id, type, created_at',
      product_returns: '++id, &return_id, product_id, condition, created_at',
      sync_queue: '++id, &client_tx_id, entity_type, action, status, created_at',
      pending_ocr_bills: '++id, &ocr_id, status, captured_at',
      team_members: '++id, &member_id, business_id, email, role, status',
      audit_logs: '++id, &log_id, actor_role, entity_type, created_at',
    });
  }
}

export const offlineDb = new StockSmartOfflineDB();

export const ALL_OFFLINE_TABLES = [
  'businesses',
  'products',
  'product_batches',
  'suppliers',
  'purchases',
  'customers',
  'sales',
  'sale_items',
  'payments',
  'expenses',
  'stock_movements',
  'product_returns',
  'sync_queue',
  'pending_ocr_bills',
  'team_members',
  'audit_logs',
] as const;

export type OfflineTableName = (typeof ALL_OFFLINE_TABLES)[number];

export async function enqueueSyncMutation(params: {
  client_tx_id?: string;
  entity_type: SyncEntityType;
  action: SyncAction;
  payload: Record<string, unknown>;
  is_demo?: boolean;
}): Promise<SyncQueueRecord> {
  const entry: SyncQueueRecord = {
    client_tx_id: params.client_tx_id ?? createClientTxId(),
    entity_type: params.entity_type,
    action: params.action,
    payload: params.payload,
    status: 'pending',
    retry_count: 0,
    created_at: new Date().toISOString(),
    is_demo: params.is_demo ?? false,
  };
  const id = await offlineDb.sync_queue.add(entry);
  return {...entry, id};
}

export async function recordAuditLog(params: {
  actor_name: string;
  actor_role: 'owner' | 'manager' | 'staff' | 'cashier';
  action: string;
  entity_type: string;
  entity_id?: string;
  summary: string;
  is_demo?: boolean;
}): Promise<void> {
  await offlineDb.audit_logs.add({
    log_id: createClientTxId(),
    actor_name: params.actor_name,
    actor_role: params.actor_role,
    action: params.action,
    entity_type: params.entity_type,
    entity_id: params.entity_id,
    summary: params.summary,
    created_at: new Date().toISOString(),
    is_demo: params.is_demo ?? false,
  });
}

export function isSupabaseConfigured(): boolean {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
  return Boolean(url && key && url !== 'MY_SUPABASE_URL');
}
