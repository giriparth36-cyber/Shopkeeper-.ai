import {
  ALL_OFFLINE_TABLES,
  createClientTxId,
  offlineDb,
  type AuditLogRecord,
  type BusinessRecord,
  type CustomerRecord,
  type ExpenseRecord,
  type PaymentRecord,
  type PendingOcrBillRecord,
  type ProductBatchRecord,
  type ProductRecord,
  type PurchaseRecord,
  type SaleItemRecord,
  type SaleRecord,
  type StockMovementRecord,
  type SupplierRecord,
  type SyncQueueRecord,
} from './offlineDb';

const DEMO_BUSINESS_ID = 'demo-biz-sharma-kirana';

function isoDaysAgo(days: number, hoursOffset = 0): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(d.getHours() - hoursOffset);
  return d.toISOString();
}

function dateDaysFromNow(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export async function clearDemoData(): Promise<number> {
  let deletedCount = 0;

  await offlineDb.transaction(
    'rw',
    ALL_OFFLINE_TABLES.map((name) => offlineDb.table(name)),
    async () => {
      for (const tableName of ALL_OFFLINE_TABLES) {
        const table = offlineDb.table(tableName);
        const demoRows = await table.filter((row: {is_demo?: boolean}) => row.is_demo === true).toArray();
        if (demoRows.length > 0) {
          const keys = demoRows
            .map((row: {id?: number}) => row.id)
            .filter((id): id is number => typeof id === 'number');
          await table.bulkDelete(keys);
          deletedCount += keys.length;
        }
      }
    },
  );

  return deletedCount;
}

export async function loadSampleStoreData(): Promise<{insertedCount: number}> {
  // Clean existing demo records first so loading sample data is idempotent and never touches real records
  await clearDemoData();

  const now = new Date().toISOString();

  const demoBusiness: BusinessRecord = {
    business_id: DEMO_BUSINESS_ID,
    name: 'Sharma Kirana & General Store (Demo)',
    owner_name: 'Rajesh Sharma',
    category: 'grocery',
    phone: '9820411234',
    email: 'sharma.kirana@example.in',
    gstin: '27AABCS1429B1Z5',
    upi_id: 'sharmakirana@okaxis',
    address: 'Shop 14, Station Road Market',
    city: 'Pune',
    state: 'Maharashtra',
    pincode: '411001',
    currency: 'INR',
    language: 'en',
    pro_mode: false,
    enable_batch_expiry: true,
    onboarding_completed: true,
    created_at: isoDaysAgo(30),
    updated_at: now,
    is_demo: true,
  };

  const products: ProductRecord[] = [
    {
      product_id: 'demo-prod-1',
      business_id: DEMO_BUSINESS_ID,
      sku: 'GRO-ATTA-5K',
      barcode: '8901725121105',
      name: 'Aashirvaad Shudh Chakki Atta 5kg',
      name_hi: 'आशीर्वाद शुद्ध चक्की आटा 5kg',
      category: 'Staples & Grains',
      unit: 'bag',
      purchase_price: 218,
      selling_price: 245,
      mrp: 265,
      gst_rate: 5,
      hsn_code: '1101',
      stock_qty: 28,
      min_stock_alert: 10,
      updated_at: now,
      is_demo: true,
    },
    {
      product_id: 'demo-prod-2',
      business_id: DEMO_BUSINESS_ID,
      sku: 'GRO-OIL-1L',
      barcode: '8906007280123',
      name: 'Fortune Kachi Ghani Mustard Oil 1L',
      name_hi: 'फॉर्च्यून सरसों तेल 1L',
      category: 'Edible Oil',
      unit: 'bottle',
      purchase_price: 138,
      selling_price: 158,
      mrp: 175,
      gst_rate: 5,
      hsn_code: '1514',
      stock_qty: 7,
      min_stock_alert: 12,
      updated_at: now,
      is_demo: true,
    },
    {
      product_id: 'demo-prod-3',
      business_id: DEMO_BUSINESS_ID,
      sku: 'GRO-SALT-1K',
      barcode: '8904043901015',
      name: 'Tata Iodized Salt 1kg',
      name_hi: 'टाटा नमक 1kg',
      category: 'Staples & Grains',
      unit: 'pack',
      purchase_price: 22,
      selling_price: 27,
      mrp: 28,
      gst_rate: 0,
      hsn_code: '2501',
      stock_qty: 54,
      min_stock_alert: 15,
      updated_at: now,
      is_demo: true,
    },
    {
      product_id: 'demo-prod-4',
      business_id: DEMO_BUSINESS_ID,
      sku: 'DAI-BUT-100',
      barcode: '8901262010016',
      name: 'Amul Pasteurised Butter 100g',
      name_hi: 'अमूल बटर 100g',
      category: 'Dairy & Chilled',
      unit: 'pack',
      purchase_price: 53,
      selling_price: 60,
      mrp: 60,
      gst_rate: 12,
      hsn_code: '0405',
      stock_qty: 14,
      min_stock_alert: 10,
      updated_at: now,
      is_demo: true,
    },
    {
      product_id: 'demo-prod-5',
      business_id: DEMO_BUSINESS_ID,
      sku: 'HOM-SURF-1K',
      barcode: '8901030865214',
      name: 'Surf Excel Easy Wash 1kg',
      name_hi: 'सर्फ एक्सेल ईज़ी वॉश 1kg',
      category: 'Home Care',
      unit: 'pack',
      purchase_price: 118,
      selling_price: 136,
      mrp: 145,
      gst_rate: 18,
      hsn_code: '3402',
      stock_qty: 5,
      min_stock_alert: 8,
      updated_at: now,
      is_demo: true,
    },
    {
      product_id: 'demo-prod-6',
      business_id: DEMO_BUSINESS_ID,
      sku: 'BEV-TEA-500',
      barcode: '8901030711909',
      name: 'Brooke Bond Red Label Tea 500g',
      name_hi: 'रेड लेबल चाय 500g',
      brand: 'Brooke Bond',
      category: 'Tea & Beverages',
      unit: 'Packet',
      purchase_price: 225,
      selling_price: 255,
      wholesale_price: 242,
      mrp: 270,
      gst_rate: 5,
      hsn_code: '0902',
      stock_qty: 19,
      min_stock_alert: 6,
      updated_at: now,
      is_demo: true,
    },
    {
      product_id: 'demo-prod-loose-1',
      business_id: DEMO_BUSINESS_ID,
      sku: 'LOOSE-SUGAR',
      name: 'Refined Sugar (Loose)',
      name_hi: 'खुली चीनी (शक्कर)',
      category: 'Loose Staples',
      unit: 'KG',
      purchase_price: 39,
      selling_price: 46,
      wholesale_price: 43,
      mrp: 50,
      gst_rate: 5,
      is_loose_item: true,
      stock_qty: 42,
      min_stock_alert: 10,
      updated_at: now,
      is_demo: true,
    },
    {
      product_id: 'demo-prod-loose-2',
      business_id: DEMO_BUSINESS_ID,
      sku: 'LOOSE-RICE',
      name: 'Kolam Basmati Rice (Loose)',
      name_hi: 'कोलम बासमती चावल',
      category: 'Loose Staples',
      unit: 'KG',
      purchase_price: 68,
      selling_price: 84,
      wholesale_price: 76,
      mrp: 92,
      gst_rate: 5,
      is_loose_item: true,
      stock_qty: 35,
      min_stock_alert: 12,
      updated_at: now,
      is_demo: true,
    },
    {
      product_id: 'demo-prod-loose-3',
      business_id: DEMO_BUSINESS_ID,
      sku: 'LOOSE-DAL',
      name: 'Unpolished Toor Dal (Loose)',
      name_hi: 'तूर दाल (खुली)',
      category: 'Loose Staples',
      unit: 'KG',
      purchase_price: 132,
      selling_price: 156,
      wholesale_price: 146,
      mrp: 168,
      gst_rate: 0,
      is_loose_item: true,
      stock_qty: 18,
      min_stock_alert: 8,
      updated_at: now,
      is_demo: true,
    },
    {
      product_id: 'demo-prod-loose-4',
      business_id: DEMO_BUSINESS_ID,
      sku: 'LOOSE-OIL',
      name: 'Cold-Pressed Groundnut Oil (Loose)',
      name_hi: 'मूंगफली तेल (खुला)',
      category: 'Edible Oil',
      unit: 'Litre',
      purchase_price: 165,
      selling_price: 192,
      wholesale_price: 180,
      mrp: 205,
      gst_rate: 5,
      is_loose_item: true,
      stock_qty: 12,
      min_stock_alert: 5,
      updated_at: now,
      is_demo: true,
    },
  ];

  const batches: ProductBatchRecord[] = [
    {
      batch_id: 'demo-batch-exp',
      product_id: 'demo-prod-4',
      product_name: 'Amul Pasteurised Butter 100g',
      batch_number: 'AML-26-A02',
      mfg_date: dateDaysFromNow(-95),
      expiry_date: dateDaysFromNow(-4),
      initial_qty: 6,
      qty_available: 4,
      purchase_price: 51,
      mrp: 60,
      created_at: isoDaysAgo(40),
      is_demo: true,
    },
    {
      batch_id: 'demo-batch-1',
      product_id: 'demo-prod-4',
      product_name: 'Amul Pasteurised Butter 100g',
      batch_number: 'AML-26-D14',
      mfg_date: dateDaysFromNow(-45),
      expiry_date: dateDaysFromNow(5),
      initial_qty: 10,
      qty_available: 6,
      purchase_price: 52,
      mrp: 60,
      created_at: isoDaysAgo(14),
      is_demo: true,
    },
    {
      batch_id: 'demo-batch-1b',
      product_id: 'demo-prod-4',
      product_name: 'Amul Pasteurised Butter 100g',
      batch_number: 'AML-26-E09',
      mfg_date: dateDaysFromNow(-12),
      expiry_date: dateDaysFromNow(24),
      initial_qty: 10,
      qty_available: 8,
      purchase_price: 54,
      mrp: 60,
      created_at: isoDaysAgo(4),
      is_demo: true,
    },
    {
      batch_id: 'demo-batch-2',
      product_id: 'demo-prod-1',
      product_name: 'Aashirvaad Shudh Chakki Atta 5kg',
      batch_number: 'ITC-ATT-882',
      mfg_date: dateDaysFromNow(-20),
      expiry_date: dateDaysFromNow(13),
      initial_qty: 30,
      qty_available: 28,
      purchase_price: 218,
      mrp: 265,
      created_at: isoDaysAgo(8),
      is_demo: true,
    },
    {
      batch_id: 'demo-batch-3',
      product_id: 'demo-prod-2',
      product_name: 'Fortune Kachi Ghani Mustard Oil 1L',
      batch_number: 'FOR-OIL-409',
      mfg_date: dateDaysFromNow(-30),
      expiry_date: dateDaysFromNow(220),
      initial_qty: 15,
      qty_available: 7,
      purchase_price: 138,
      mrp: 175,
      created_at: isoDaysAgo(14),
      is_demo: true,
    },
  ];

  const suppliers: SupplierRecord[] = [
    {
      supplier_id: 'demo-sup-1',
      name: 'Mahalaxmi Wholesale Distributors',
      contact_person: 'Suresh Agarwal',
      phone: '9822104455',
      gstin: '27AADCM9081K1Z2',
      city: 'Pune',
      balance_payable: 14850,
      created_at: isoDaysAgo(28),
      is_demo: true,
    },
    {
      supplier_id: 'demo-sup-2',
      name: 'Deccan Dairy & FMCG Agency',
      contact_person: 'Nikhil Deshmukh',
      phone: '9765221980',
      gstin: '27BBPCD4420R1Z8',
      city: 'Pune',
      balance_payable: 4200,
      created_at: isoDaysAgo(21),
      is_demo: true,
    },
  ];

  const purchases: PurchaseRecord[] = [
    {
      purchase_id: 'demo-pur-1',
      supplier_id: 'demo-sup-1',
      supplier_name: 'Mahalaxmi Wholesale Distributors',
      invoice_number: 'MWD/26-27/1042',
      invoice_date: isoDaysAgo(4).slice(0, 10),
      subtotal: 18400,
      gst_amount: 1120,
      total_amount: 19520,
      payment_status: 'partial',
      created_at: isoDaysAgo(4),
      is_demo: true,
    },
    {
      purchase_id: 'demo-pur-2',
      supplier_id: 'demo-sup-2',
      supplier_name: 'Deccan Dairy & FMCG Agency',
      invoice_number: 'DDA/26-27/0389',
      invoice_date: isoDaysAgo(2).slice(0, 10),
      subtotal: 7600,
      gst_amount: 740,
      total_amount: 8340,
      payment_status: 'paid',
      created_at: isoDaysAgo(2),
      is_demo: true,
    },
  ];

  const customers: CustomerRecord[] = [
    {
      customer_id: 'demo-cust-1',
      name: 'Sunita Kulkarni',
      phone: '9890123401',
      address: 'Flat 302, Sai Residency',
      khata_balance: 1420,
      credit_limit: 5000,
      last_tx_at: isoDaysAgo(0, 3),
      created_at: isoDaysAgo(25),
      is_demo: true,
    },
    {
      customer_id: 'demo-cust-2',
      name: 'Ramesh Jadhav',
      phone: '9823456109',
      address: 'Lane 4, Shivajinagar',
      khata_balance: 2850,
      credit_limit: 4000,
      last_tx_at: isoDaysAgo(1, 5),
      created_at: isoDaysAgo(20),
      is_demo: true,
    },
    {
      customer_id: 'demo-cust-3',
      name: 'Meena Patil',
      phone: '9764118922',
      address: 'B-12, Green Park Society',
      khata_balance: 0,
      credit_limit: 3000,
      last_tx_at: isoDaysAgo(2, 2),
      created_at: isoDaysAgo(15),
      is_demo: true,
    },
  ];

  const sales: SaleRecord[] = [
    {
      sale_id: 'demo-sale-1',
      invoice_number: 'SS-2026-0101',
      customer_id: 'demo-cust-3',
      customer_name: 'Meena Patil',
      subtotal: 658,
      discount_amount: 0,
      gst_amount: 33,
      total_amount: 691,
      cost_amount: 581,
      profit_amount: 110,
      payment_mode: 'upi',
      status: 'completed',
      created_at: isoDaysAgo(0, 1),
      is_demo: true,
    },
    {
      sale_id: 'demo-sale-2',
      invoice_number: 'SS-2026-0102',
      customer_id: 'demo-cust-1',
      customer_name: 'Sunita Kulkarni',
      subtotal: 490,
      discount_amount: 10,
      gst_amount: 24,
      total_amount: 504,
      cost_amount: 436,
      profit_amount: 68,
      payment_mode: 'khata',
      status: 'completed',
      created_at: isoDaysAgo(0, 3),
      is_demo: true,
    },
    {
      sale_id: 'demo-sale-3',
      invoice_number: 'SS-2026-0103',
      customer_name: 'Walk-in Customer',
      subtotal: 391,
      discount_amount: 0,
      gst_amount: 29,
      total_amount: 420,
      cost_amount: 343,
      profit_amount: 77,
      payment_mode: 'cash',
      status: 'completed',
      created_at: isoDaysAgo(1, 2),
      is_demo: true,
    },
  ];

  const saleItems: SaleItemRecord[] = [
    {
      sale_item_id: 'demo-si-1',
      sale_id: 'demo-sale-1',
      product_id: 'demo-prod-1',
      product_name: 'Aashirvaad Shudh Chakki Atta 5kg',
      batch_id: 'demo-batch-2',
      qty: 1,
      unit_price: 245,
      cost_price: 218,
      gst_rate: 5,
      line_total: 245,
      is_demo: true,
    },
    {
      sale_item_id: 'demo-si-2',
      sale_id: 'demo-sale-1',
      product_id: 'demo-prod-2',
      product_name: 'Fortune Kachi Ghani Mustard Oil 1L',
      batch_id: 'demo-batch-3',
      qty: 1,
      unit_price: 158,
      cost_price: 138,
      gst_rate: 5,
      line_total: 158,
      is_demo: true,
    },
    {
      sale_item_id: 'demo-si-3',
      sale_id: 'demo-sale-1',
      product_id: 'demo-prod-6',
      product_name: 'Brooke Bond Red Label Tea 500g',
      qty: 1,
      unit_price: 255,
      cost_price: 225,
      gst_rate: 5,
      line_total: 255,
      is_demo: true,
    },
  ];

  const payments: PaymentRecord[] = [
    {
      payment_id: 'demo-pay-1',
      party_type: 'customer',
      party_id: 'demo-cust-2',
      party_name: 'Ramesh Jadhav',
      direction: 'in',
      amount: 1000,
      mode: 'upi',
      reference: 'UPI-431998201',
      notes: 'Monthly Khata partial settlement',
      created_at: isoDaysAgo(1, 4),
      is_demo: true,
    },
    {
      payment_id: 'demo-pay-2',
      party_type: 'supplier',
      party_id: 'demo-sup-1',
      party_name: 'Mahalaxmi Wholesale Distributors',
      direction: 'out',
      amount: 5000,
      mode: 'bank',
      reference: 'IMPS-991023',
      notes: 'Against bill MWD/26-27/1042',
      created_at: isoDaysAgo(3),
      is_demo: true,
    },
  ];

  const expenses: ExpenseRecord[] = [
    {
      expense_id: 'demo-exp-1',
      category: 'Electricity Bill',
      description: 'MSEDCL Shop Meter — Monthly Bill',
      amount: 2450,
      payment_mode: 'upi',
      expense_date: isoDaysAgo(2).slice(0, 10),
      created_at: isoDaysAgo(2),
      is_demo: true,
    },
    {
      expense_id: 'demo-exp-2',
      category: 'Packaging & Bags',
      description: 'Eco paper carry bags (500 pcs)',
      amount: 680,
      payment_mode: 'cash',
      expense_date: isoDaysAgo(0).slice(0, 10),
      created_at: isoDaysAgo(0, 4),
      is_demo: true,
    },
  ];

  const stockMovements: StockMovementRecord[] = [
    {
      movement_id: 'demo-mv-1',
      product_id: 'demo-prod-1',
      product_name: 'Aashirvaad Shudh Chakki Atta 5kg',
      batch_id: 'demo-batch-2',
      type: 'sale',
      qty_delta: -1,
      reference_id: 'SS-2026-0101',
      reason: 'POS Bill SS-2026-0101',
      created_at: isoDaysAgo(0, 1),
      is_demo: true,
    },
    {
      movement_id: 'demo-mv-2',
      product_id: 'demo-prod-4',
      product_name: 'Amul Pasteurised Butter 100g',
      batch_id: 'demo-batch-1',
      type: 'purchase',
      qty_delta: 20,
      reference_id: 'DDA/26-27/0389',
      reason: 'Supplier stock inward',
      created_at: isoDaysAgo(2),
      is_demo: true,
    },
  ];

  const pendingOcrBills: PendingOcrBillRecord[] = [
    {
      ocr_id: 'demo-ocr-1',
      supplier_name: 'Mahalaxmi Wholesale Distributors',
      invoice_number: 'MWD/26-27/1088',
      captured_at: isoDaysAgo(0, 2),
      extracted_items_count: 12,
      estimated_total: 11420,
      status: 'review_needed',
      is_demo: true,
    },
  ];

  const syncQueue: SyncQueueRecord[] = [
    {
      client_tx_id: createClientTxId(),
      entity_type: 'sales',
      action: 'create',
      payload: {sale_id: 'demo-sale-1', invoice_number: 'SS-2026-0101', total_amount: 691},
      status: 'synced',
      retry_count: 0,
      created_at: isoDaysAgo(0, 1),
      is_demo: true,
    },
    {
      client_tx_id: createClientTxId(),
      entity_type: 'sales',
      action: 'create',
      payload: {sale_id: 'demo-sale-2', invoice_number: 'SS-2026-0102', total_amount: 504},
      status: 'pending',
      retry_count: 0,
      created_at: isoDaysAgo(0, 3),
      is_demo: true,
    },
    {
      client_tx_id: createClientTxId(),
      entity_type: 'expenses',
      action: 'create',
      payload: {expense_id: 'demo-exp-2', amount: 680},
      status: 'pending',
      retry_count: 0,
      created_at: isoDaysAgo(0, 4),
      is_demo: true,
    },
  ];

  const auditLogs: AuditLogRecord[] = [
    {
      log_id: 'demo-audit-1',
      actor_name: 'Rajesh Sharma',
      actor_role: 'owner',
      action: 'LOAD_DEMO_DATA',
      entity_type: 'businesses',
      entity_id: DEMO_BUSINESS_ID,
      summary: 'Loaded sample Kirana store dataset (is_demo: true)',
      created_at: now,
      is_demo: true,
    },
    {
      log_id: 'demo-audit-2',
      actor_name: 'Priya Verma',
      actor_role: 'cashier',
      action: 'CREATE_SALE',
      entity_type: 'sales',
      entity_id: 'demo-sale-1',
      summary: 'Created POS bill SS-2026-0101 for ₹691 (UPI)',
      created_at: isoDaysAgo(0, 1),
      is_demo: true,
    },
  ];

  await offlineDb.transaction(
    'rw',
    ALL_OFFLINE_TABLES.map((name) => offlineDb.table(name)),
    async () => {
      await offlineDb.businesses.add(demoBusiness);
      await offlineDb.products.bulkAdd(products);
      await offlineDb.product_batches.bulkAdd(batches);
      await offlineDb.suppliers.bulkAdd(suppliers);
      await offlineDb.purchases.bulkAdd(purchases);
      await offlineDb.customers.bulkAdd(customers);
      await offlineDb.sales.bulkAdd(sales);
      await offlineDb.sale_items.bulkAdd(saleItems);
      await offlineDb.payments.bulkAdd(payments);
      await offlineDb.expenses.bulkAdd(expenses);
      await offlineDb.stock_movements.bulkAdd(stockMovements);
      await offlineDb.pending_ocr_bills.bulkAdd(pendingOcrBills);
      await offlineDb.sync_queue.bulkAdd(syncQueue);
      await offlineDb.audit_logs.bulkAdd(auditLogs);
    },
  );

  const insertedCount =
    1 +
    products.length +
    batches.length +
    suppliers.length +
    purchases.length +
    customers.length +
    sales.length +
    saleItems.length +
    payments.length +
    expenses.length +
    stockMovements.length +
    pendingOcrBills.length +
    syncQueue.length +
    auditLogs.length;

  return {insertedCount};
}
