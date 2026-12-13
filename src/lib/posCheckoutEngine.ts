import {
  createClientTxId,
  enqueueSyncMutation,
  offlineDb,
  recordAuditLog,
  type CustomerRecord,
  type PaymentRecord,
  type PaymentSplitEntry,
  type ProductBatchRecord,
  type ProductRecord,
  type SaleItemRecord,
  type SaleRecord,
} from '../db/offlineDb';
import type {PosCartItem} from '../types/cart';
import {computeSellableStock, deductStockFEFO} from './inventoryEngine';
import {syncPendingQueue} from './syncEngine';

export interface BillLineCalculation {
  item: PosCartItem;
  grossAmount: number;
  itemDiscount: number;
  taxableValue: number;
  gstAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  lineTotal: number;
}

export interface BillSummaryCalculation {
  lines: BillLineCalculation[];
  grossSubtotal: number;
  itemDiscountTotal: number;
  billDiscountAmount: number;
  totalDiscount: number;
  taxableSubtotal: number;
  gstAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  grandTotal: number;
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Calculates itemized subtotal, per-item discounts, bill discount,
 * CGST/SGST breakdown, and final total.
 */
export function calculateBillSummary(
  items: PosCartItem[],
  rawBillDiscount = 0,
): BillSummaryCalculation {
  const safeBillDiscountInput = Number.isFinite(rawBillDiscount) && rawBillDiscount > 0 ? rawBillDiscount : 0;

  let grossSubtotal = 0;
  let itemDiscountTotal = 0;

  const preliminary = items.map((item) => {
    const grossAmount = round2(item.qty * item.unit_price);
    const maxItemDisc = grossAmount;
    const itemDiscount = round2(
      Math.min(maxItemDisc, Math.max(0, Number(item.item_discount ?? 0) || 0)),
    );
    const afterItemDisc = round2(grossAmount - itemDiscount);
    grossSubtotal += grossAmount;
    itemDiscountTotal += itemDiscount;
    return {item, grossAmount, itemDiscount, afterItemDisc};
  });

  const subtotalAfterItemDisc = round2(grossSubtotal - itemDiscountTotal);
  const billDiscountAmount = round2(Math.min(subtotalAfterItemDisc, safeBillDiscountInput));

  // Distribute bill discount proportionally across lines so GST split stays exact
  let taxableSubtotal = 0;
  let gstAmount = 0;

  const lines: BillLineCalculation[] = preliminary.map((entry) => {
    const proportionalBillDisc =
      subtotalAfterItemDisc > 0
        ? round2((entry.afterItemDisc / subtotalAfterItemDisc) * billDiscountAmount)
        : 0;
    const taxableValue = round2(Math.max(0, entry.afterItemDisc - proportionalBillDisc));
    const lineGst = round2((taxableValue * entry.item.gst_rate) / 100);
    const cgstAmount = round2(lineGst / 2);
    const sgstAmount = round2(lineGst - cgstAmount);
    const lineTotal = round2(taxableValue + lineGst);

    taxableSubtotal += taxableValue;
    gstAmount += lineGst;

    return {
      item: entry.item,
      grossAmount: entry.grossAmount,
      itemDiscount: entry.itemDiscount,
      taxableValue,
      gstAmount: lineGst,
      cgstAmount,
      sgstAmount,
      lineTotal,
    };
  });

  taxableSubtotal = round2(taxableSubtotal);
  gstAmount = round2(gstAmount);
  const cgstAmount = round2(gstAmount / 2);
  const sgstAmount = round2(gstAmount - cgstAmount);
  const grandTotal = round2(taxableSubtotal + gstAmount);

  return {
    lines,
    grossSubtotal: round2(grossSubtotal),
    itemDiscountTotal: round2(itemDiscountTotal),
    billDiscountAmount,
    totalDiscount: round2(itemDiscountTotal + billDiscountAmount),
    taxableSubtotal,
    gstAmount,
    cgstAmount,
    sgstAmount,
    grandTotal,
  };
}

export interface StockGuardViolation {
  product_id: string;
  product_name: string;
  unit: string;
  requested_qty: number;
  sellable_qty: number;
  expired_qty: number;
}

/**
 * STRICT STOCK GUARD:
 * Aggregates requested quantity per product across all cart lines (including loose items)
 * and blocks sale completion if requested quantity exceeds non-expired sellable stock.
 */
export function validateCartStockGuard(
  items: PosCartItem[],
  products: ProductRecord[],
  batchesByProduct: Map<string, ProductBatchRecord[]>,
): StockGuardViolation[] {
  const qtyByProduct = new Map<string, number>();
  for (const item of items) {
    qtyByProduct.set(
      item.product_id,
      Math.round(((qtyByProduct.get(item.product_id) ?? 0) + item.qty) * 1000) / 1000,
    );
  }

  const productMap = new Map(products.map((p) => [p.product_id, p]));
  const violations: StockGuardViolation[] = [];

  for (const [productId, requestedQty] of qtyByProduct.entries()) {
    const product = productMap.get(productId);
    if (!product) {
      violations.push({
        product_id: productId,
        product_name: 'Unknown product',
        unit: 'pcs',
        requested_qty: requestedQty,
        sellable_qty: 0,
        expired_qty: 0,
      });
      continue;
    }

    const batches = batchesByProduct.get(productId) ?? [];
    const summary = computeSellableStock(product, batches);
    if (requestedQty > summary.sellableQty + 0.0001) {
      violations.push({
        product_id: productId,
        product_name: product.name,
        unit: product.unit,
        requested_qty: requestedQty,
        sellable_qty: summary.sellableQty,
        expired_qty: summary.expiredQty,
      });
    }
  }

  return violations;
}

export function generateInvoiceNumber(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = String(Math.floor(1000 + Math.random() * 9000));
  return `SS-${y}${m}${d}-${rand}`;
}

export interface CompleteSaleParams {
  businessId: string;
  items: PosCartItem[];
  billDiscount: number;
  paymentMode: 'cash' | 'upi' | 'card' | 'khata' | 'split';
  paymentSplits?: PaymentSplitEntry[];
  customer?: CustomerRecord | null;
  actorName: string;
}

export interface CompleteSaleResult {
  clientTxId: string;
  sale: SaleRecord;
  saleItems: SaleItemRecord[];
  syncTriggered: boolean;
}

/**
 * Atomic Offline-First POS Checkout:
 * 1. Generates UUID client_tx_id.
 * 2. Runs single Dexie rw transaction:
 *    - Enforces Strict Stock Guard via Stage 3 deductStockFEFO()
 *    - Deducts earliest non-expired batches first & records exact batch COGS on sale_items
 *    - Saves SaleRecord, SaleItemRecord[], PaymentRecord(s), and updates Customer Khata balance
 *    - Enqueues process_offline_sale payload into sync_queue
 *    - Appends tamper-proof local audit_logs record
 * 3. Triggers immediate background cloud sync if navigator.onLine.
 */
export async function completeOfflineSale(
  params: CompleteSaleParams,
): Promise<CompleteSaleResult> {
  if (params.items.length === 0) {
    throw new Error('Cart is empty. Add at least one item before completing a sale.');
  }

  const calc = calculateBillSummary(params.items, params.billDiscount);

  // Normalize payment splits
  let normalizedSplits: PaymentSplitEntry[] = [];
  if (params.paymentMode === 'split') {
    normalizedSplits = (params.paymentSplits ?? [])
      .filter((s) => Number.isFinite(s.amount) && s.amount > 0)
      .map((s) => ({mode: s.mode, amount: round2(s.amount)}));

    const splitSum = round2(normalizedSplits.reduce((sum, s) => sum + s.amount, 0));
    if (normalizedSplits.length < 2) {
      throw new Error('Split payment requires at least two payment modes with amounts > ₹0.');
    }
    if (Math.abs(splitSum - calc.grandTotal) > 0.05) {
      throw new Error(
        `Split payment total (₹${splitSum.toFixed(2)}) must match Bill Total (₹${calc.grandTotal.toFixed(2)}).`,
      );
    }
  } else {
    normalizedSplits = [{mode: params.paymentMode, amount: calc.grandTotal}];
  }

  const khataAmount = round2(
    normalizedSplits
      .filter((s) => s.mode === 'khata')
      .reduce((sum, s) => sum + s.amount, 0),
  );

  if (khataAmount > 0 && !params.customer) {
    throw new Error('Please select or add a Customer to post Credit (Udhaar) to Khata.');
  }

  const clientTxId = createClientTxId();
  const saleId = createClientTxId();
  const invoiceNumber = generateInvoiceNumber();
  const nowIso = new Date().toISOString();

  const {saleRecord, saleItemRecords} = await offlineDb.transaction(
    'rw',
    [
      offlineDb.products,
      offlineDb.product_batches,
      offlineDb.sales,
      offlineDb.sale_items,
      offlineDb.payments,
      offlineDb.customers,
      offlineDb.stock_movements,
      offlineDb.sync_queue,
      offlineDb.audit_logs,
    ],
    async () => {
      // Pre-check Strict Stock Guard for aggregated product quantities inside transaction
      const allProducts = await offlineDb.products.toArray();
      const allBatches = await offlineDb.product_batches.toArray();
      const batchesMap = new Map<string, ProductBatchRecord[]>();
      for (const b of allBatches) {
        const list = batchesMap.get(b.product_id) ?? [];
        list.push(b);
        batchesMap.set(b.product_id, list);
      }

      const violations = validateCartStockGuard(params.items, allProducts, batchesMap);
      if (violations.length > 0) {
        const first = violations[0];
        throw new Error(
          `Strict Stock Guard: ${first.product_name} only has ${first.sellable_qty} ${first.unit} non-expired sellable stock (requested ${first.requested_qty} ${first.unit}).`,
        );
      }

      let totalCogs = 0;
      let isDemoSale = false;
      const saleItems: SaleItemRecord[] = [];

      for (const line of calc.lines) {
        const prod = allProducts.find((p) => p.product_id === line.item.product_id);
        if (prod?.is_demo) {
          isDemoSale = true;
        }

        // Reuse Stage 3 FEFO deduction helper atomically inside this transaction
        const fefo = await deductStockFEFO(line.item.product_id, line.item.qty, {
          referenceId: invoiceNumber,
          reason: `POS Sale ${invoiceNumber}`,
          actorName: params.actorName,
          movementType: 'sale',
          skipSyncAndAudit: true,
        });

        totalCogs += fefo.total_cogs;
        const primaryAlloc = fefo.allocations[0];

        const saleItem: SaleItemRecord = {
          sale_item_id: createClientTxId(),
          sale_id: saleId,
          product_id: line.item.product_id,
          product_name: line.item.name,
          unit: line.item.unit,
          display_weight: line.item.display_weight,
          batch_id: primaryAlloc?.batch_id,
          batch_number: primaryAlloc?.batch_number,
          qty: line.item.qty,
          unit_price: line.item.unit_price,
          cost_price: fefo.weighted_unit_cost,
          discount_amount: line.item.item_discount ?? 0,
          gst_rate: line.item.gst_rate,
          gst_amount: line.gstAmount,
          line_total: line.lineTotal,
          is_demo: isDemoSale,
        };

        saleItems.push(saleItem);
      }

      totalCogs = round2(totalCogs);
      const profitAmount = round2(calc.taxableSubtotal - totalCogs);

      const sale: SaleRecord = {
        sale_id: saleId,
        client_tx_id: clientTxId,
        invoice_number: invoiceNumber,
        customer_id: params.customer?.customer_id,
        customer_name: params.customer?.name ?? 'Walk-in Customer',
        customer_phone: params.customer?.phone,
        subtotal: calc.grossSubtotal,
        discount_amount: calc.totalDiscount,
        item_discount_total: calc.itemDiscountTotal,
        bill_discount_amount: calc.billDiscountAmount,
        gst_amount: calc.gstAmount,
        cgst_amount: calc.cgstAmount,
        sgst_amount: calc.sgstAmount,
        total_amount: calc.grandTotal,
        cost_amount: totalCogs,
        profit_amount: profitAmount,
        payment_mode: params.paymentMode,
        payment_splits: normalizedSplits,
        status: 'completed',
        created_at: nowIso,
        is_demo: isDemoSale,
      };

      await offlineDb.sales.add(sale);
      await offlineDb.sale_items.bulkAdd(saleItems);

      // Record immediate paid portions (Cash / UPI / Card) into payments table
      for (const split of normalizedSplits) {
        if (split.mode === 'khata') continue;
        const payment: PaymentRecord = {
          payment_id: createClientTxId(),
          party_type: 'customer',
          party_id: params.customer?.customer_id ?? 'walk-in',
          party_name: params.customer?.name ?? 'Walk-in Customer',
          direction: 'in',
          amount: split.amount,
          mode: split.mode,
          reference: invoiceNumber,
          notes: `POS Sale ${invoiceNumber} (${split.mode.toUpperCase()})`,
          created_at: nowIso,
          is_demo: isDemoSale,
        };
        await offlineDb.payments.add(payment);
      }

      // Post Credit (Udhaar) amount to Customer Khata balance atomically
      if (khataAmount > 0 && params.customer) {
        const dbCustomer = await offlineDb.customers
          .where('customer_id')
          .equals(params.customer.customer_id)
          .first();

        if (dbCustomer && dbCustomer.id !== undefined) {
          await offlineDb.customers.update(dbCustomer.id, {
            khata_balance: round2(dbCustomer.khata_balance + khataAmount),
            last_tx_at: nowIso,
          });
        }
      }

      // Aggregate product_id + qty payload for server-side tamper-proof process_offline_sale RPC
      const rpcQtyByProduct = new Map<string, number>();
      for (const item of params.items) {
        rpcQtyByProduct.set(
          item.product_id,
          Math.round(((rpcQtyByProduct.get(item.product_id) ?? 0) + item.qty) * 1000) / 1000,
        );
      }

      const rpcItems = Array.from(rpcQtyByProduct.entries()).map(([product_id, qty]) => ({
        product_id,
        qty,
      }));

      await enqueueSyncMutation({
        client_tx_id: clientTxId,
        entity_type: 'sales',
        action: 'create',
        payload: {
          rpc: 'process_offline_sale',
          business_id: params.businessId,
          sale_id: saleId,
          invoice_number: invoiceNumber,
          customer_id: params.customer?.customer_id ?? null,
          payment_mode: params.paymentMode,
          payment_splits: normalizedSplits,
          discount_amount: calc.totalDiscount,
          items: rpcItems,
        },
        is_demo: isDemoSale,
      });

      await recordAuditLog({
        actor_name: params.actorName,
        actor_role: 'owner',
        action: 'CREATE_POS_SALE',
        entity_type: 'sales',
        entity_id: saleId,
        summary: `POS Bill ${invoiceNumber} · ₹${calc.grandTotal.toFixed(2)} (${params.paymentMode.toUpperCase()}) · FEFO COGS ₹${totalCogs.toFixed(2)}`,
        is_demo: isDemoSale,
      });

      return {saleRecord: sale, saleItemRecords: saleItems};
    },
  );

  // Trigger non-blocking background sync immediately when online
  let syncTriggered = false;
  if (typeof navigator !== 'undefined' && navigator.onLine) {
    syncTriggered = true;
    void syncPendingQueue().catch(() => {
      // Queue remains safely persisted in IndexedDB for next retry
    });
  }

  return {
    clientTxId,
    sale: saleRecord,
    saleItems: saleItemRecords,
    syncTriggered,
  };
}
