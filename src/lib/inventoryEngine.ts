import {
  createClientTxId,
  enqueueSyncMutation,
  offlineDb,
  recordAuditLog,
  type ProductBatchRecord,
  type ProductRecord,
  type ProductReturnRecord,
} from '../db/offlineDb';

export type ExpiryBucket = 'expired' | 'lte7' | 'lte15' | 'lte30' | 'safe';

export function getTodayYmd(referenceDate = new Date()): string {
  const year = referenceDate.getFullYear();
  const month = String(referenceDate.getMonth() + 1).padStart(2, '0');
  const day = String(referenceDate.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function daysUntilExpiry(expiryDate: string, referenceDate = new Date()): number {
  const today = new Date(`${getTodayYmd(referenceDate)}T00:00:00`);
  const expiry = new Date(`${expiryDate.slice(0, 10)}T00:00:00`);
  const diffMs = expiry.getTime() - today.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

export function isBatchExpired(expiryDate: string, referenceDate = new Date()): boolean {
  if (!expiryDate) return false;
  return daysUntilExpiry(expiryDate, referenceDate) < 0;
}

export function getBatchExpiryBucket(expiryDate: string, referenceDate = new Date()): ExpiryBucket {
  const days = daysUntilExpiry(expiryDate, referenceDate);
  if (days < 0) return 'expired';
  if (days <= 7) return 'lte7';
  if (days <= 15) return 'lte15';
  if (days <= 30) return 'lte30';
  return 'safe';
}

export interface SellableStockSummary {
  sellableQty: number;
  expiredQty: number;
  hasBatches: boolean;
}

/**
 * STRICT RULE: Automatically excludes expired batches from sellable stock calculation.
 */
export function computeSellableStock(
  product: ProductRecord,
  productBatches: ProductBatchRecord[],
  referenceDate = new Date(),
): SellableStockSummary {
  if (productBatches.length > 0) {
    let sellableQty = 0;
    let expiredQty = 0;
    for (const batch of productBatches) {
      if (batch.qty_available <= 0) continue;
      if (isBatchExpired(batch.expiry_date, referenceDate)) {
        expiredQty += batch.qty_available;
      } else {
        sellableQty += batch.qty_available;
      }
    }
    return {
      sellableQty: Number(sellableQty.toFixed(3)),
      expiredQty: Number(expiredQty.toFixed(3)),
      hasBatches: true,
    };
  }

  // Non-batched product with optional single expiry_date
  if (product.expiry_date && isBatchExpired(product.expiry_date, referenceDate)) {
    return {
      sellableQty: 0,
      expiredQty: Math.max(0, product.stock_qty),
      hasBatches: false,
    };
  }

  return {
    sellableQty: Math.max(0, Number(product.stock_qty.toFixed(3))),
    expiredQty: 0,
    hasBatches: false,
  };
}

export interface FefoBatchAllocation {
  batch_id?: string;
  batch_number?: string;
  expiry_date?: string;
  qty: number;
  unit_cost: number;
  total_cost: number;
}

export interface FefoDeductionResult {
  product_id: string;
  product_name: string;
  deducted_qty: number;
  total_cogs: number;
  weighted_unit_cost: number;
  remaining_sellable_stock: number;
  allocations: FefoBatchAllocation[];
}

/**
 * Reusable FEFO stock deduction engine in Dexie.
 * Always deducts from the earliest non-expired batch first (expiry_date ASC),
 * strictly excludes expired batches, and returns actual batch COGS.
 */
export async function deductStockFEFO(
  productId: string,
  qty: number,
  options?: {
    referenceId?: string;
    reason?: string;
    actorName?: string;
    movementType?: 'sale' | 'adjustment' | 'damaged' | 'missing';
    skipSyncAndAudit?: boolean;
  },
): Promise<FefoDeductionResult> {
  const requestedQty = Number(qty);
  if (!Number.isFinite(requestedQty) || requestedQty <= 0) {
    throw new Error('Deduction quantity must be greater than 0.');
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const movementType = options?.movementType ?? 'sale';

  return await offlineDb.transaction(
    'rw',
    [
      offlineDb.products,
      offlineDb.product_batches,
      offlineDb.stock_movements,
      offlineDb.sync_queue,
      offlineDb.audit_logs,
    ],
    async () => {
      const product = await offlineDb.products.where('product_id').equals(productId).first();
      if (!product || product.id === undefined) {
        throw new Error('Product not found in local inventory.');
      }

      const allBatches = await offlineDb.product_batches
        .where('product_id')
        .equals(productId)
        .toArray();

      const summary = computeSellableStock(product, allBatches, now);
      if (summary.sellableQty + 0.0001 < requestedQty) {
        throw new Error(
          `Insufficient non-expired sellable stock for ${product.name} (available: ${summary.sellableQty} ${product.unit}, requested: ${requestedQty} ${product.unit}).`,
        );
      }

      const allocations: FefoBatchAllocation[] = [];
      let remaining = requestedQty;
      let totalCogs = 0;

      if (allBatches.length > 0) {
        // Strictly filter out expired batches and sort earliest expiry_date ASC (FEFO)
        const eligibleBatches = allBatches
          .filter((b) => b.qty_available > 0 && !isBatchExpired(b.expiry_date, now))
          .sort((a, b) => {
            const dateCmp = a.expiry_date.localeCompare(b.expiry_date);
            if (dateCmp !== 0) return dateCmp;
            return a.created_at.localeCompare(b.created_at);
          });

        for (const batch of eligibleBatches) {
          if (remaining <= 0.0001) break;
          const take = Number(Math.min(remaining, batch.qty_available).toFixed(3));
          const nextBatchQty = Number(Math.max(0, batch.qty_available - take).toFixed(3));
          const lineCost = Number((take * batch.purchase_price).toFixed(2));

          if (batch.id !== undefined) {
            await offlineDb.product_batches.update(batch.id, {qty_available: nextBatchQty});
          }

          allocations.push({
            batch_id: batch.batch_id,
            batch_number: batch.batch_number,
            expiry_date: batch.expiry_date,
            qty: take,
            unit_cost: batch.purchase_price,
            total_cost: lineCost,
          });

          await offlineDb.stock_movements.add({
            movement_id: createClientTxId(),
            product_id: product.product_id,
            product_name: product.name,
            batch_id: batch.batch_id,
            type: movementType,
            qty_delta: -take,
            unit_cost: batch.purchase_price,
            reference_id: options?.referenceId,
            reason:
              options?.reason ??
              `FEFO deduction from batch ${batch.batch_number} (exp ${batch.expiry_date})`,
            created_at: nowIso,
            is_demo: product.is_demo ?? false,
          });

          totalCogs += lineCost;
          remaining = Number((remaining - take).toFixed(3));
        }
      } else {
        // Non-batched product deduction
        const lineCost = Number((requestedQty * product.purchase_price).toFixed(2));
        allocations.push({
          qty: requestedQty,
          unit_cost: product.purchase_price,
          total_cost: lineCost,
        });

        await offlineDb.stock_movements.add({
          movement_id: createClientTxId(),
          product_id: product.product_id,
          product_name: product.name,
          type: movementType,
          qty_delta: -requestedQty,
          unit_cost: product.purchase_price,
          reference_id: options?.referenceId,
          reason: options?.reason ?? `Stock deduction (${movementType})`,
          created_at: nowIso,
          is_demo: product.is_demo ?? false,
        });

        totalCogs = lineCost;
      }

      const remainingSellableStock = Number(
        Math.max(0, summary.sellableQty - requestedQty).toFixed(3),
      );

      await offlineDb.products.update(product.id, {
        stock_qty: remainingSellableStock,
        updated_at: nowIso,
      });

      if (!options?.skipSyncAndAudit) {
        await enqueueSyncMutation({
          entity_type: 'stock_movements',
          action: 'create',
          payload: {
            product_id: product.product_id,
            movement_type: movementType,
            qty_deducted: requestedQty,
            total_cogs: Number(totalCogs.toFixed(2)),
            allocations,
            reason: options?.reason ?? 'FEFO stock deduction',
          },
          is_demo: product.is_demo ?? false,
        });

        await recordAuditLog({
          actor_name: options?.actorName ?? 'Shop Owner',
          actor_role: 'owner',
          action: 'FEFO_STOCK_DEDUCT',
          entity_type: 'products',
          entity_id: product.product_id,
          summary: `Deducted ${requestedQty} ${product.unit} of ${product.name} via FEFO (COGS ₹${totalCogs.toFixed(2)})`,
          is_demo: product.is_demo ?? false,
        });
      }

      return {
        product_id: product.product_id,
        product_name: product.name,
        deducted_qty: requestedQty,
        total_cogs: Number(totalCogs.toFixed(2)),
        weighted_unit_cost: Number((totalCogs / requestedQty).toFixed(2)),
        remaining_sellable_stock: remainingSellableStock,
        allocations,
      };
    },
  );
}

export async function addProductBatch(params: {
  productId: string;
  batchNumber: string;
  purchasePrice: number;
  mrp?: number;
  mfgDate?: string;
  expiryDate: string;
  quantity: number;
  actorName?: string;
}): Promise<ProductBatchRecord> {
  if (!params.batchNumber.trim()) {
    throw new Error('Batch number is required.');
  }
  if (!params.expiryDate) {
    throw new Error('Expiry date is required.');
  }
  if (!Number.isFinite(params.quantity) || params.quantity <= 0) {
    throw new Error('Batch quantity must be greater than 0.');
  }
  if (!Number.isFinite(params.purchasePrice) || params.purchasePrice < 0) {
    throw new Error('Purchase price cannot be negative.');
  }

  const now = new Date();
  const nowIso = now.toISOString();

  return await offlineDb.transaction(
    'rw',
    [
      offlineDb.products,
      offlineDb.product_batches,
      offlineDb.stock_movements,
      offlineDb.sync_queue,
      offlineDb.audit_logs,
    ],
    async () => {
      const product = await offlineDb.products.where('product_id').equals(params.productId).first();
      if (!product || product.id === undefined) {
        throw new Error('Selected product not found.');
      }

      const batchRecord: ProductBatchRecord = {
        batch_id: createClientTxId(),
        product_id: product.product_id,
        product_name: product.name,
        batch_number: params.batchNumber.trim().toUpperCase(),
        mfg_date: params.mfgDate || undefined,
        expiry_date: params.expiryDate,
        initial_qty: params.quantity,
        qty_available: params.quantity,
        purchase_price: params.purchasePrice,
        mrp: params.mrp ?? product.mrp,
        created_at: nowIso,
        is_demo: product.is_demo ?? false,
      };

      const id = await offlineDb.product_batches.add(batchRecord);

      // Recalculate sellable stock strictly excluding expired batches
      const allBatches = await offlineDb.product_batches
        .where('product_id')
        .equals(product.product_id)
        .toArray();
      const {sellableQty} = computeSellableStock(product, allBatches, now);

      await offlineDb.products.update(product.id, {
        stock_qty: sellableQty,
        updated_at: nowIso,
      });

      await offlineDb.stock_movements.add({
        movement_id: createClientTxId(),
        product_id: product.product_id,
        product_name: product.name,
        batch_id: batchRecord.batch_id,
        type: 'purchase',
        qty_delta: params.quantity,
        unit_cost: params.purchasePrice,
        reason: `Added batch ${batchRecord.batch_number} (exp ${batchRecord.expiry_date})`,
        created_at: nowIso,
        is_demo: product.is_demo ?? false,
      });

      await enqueueSyncMutation({
        entity_type: 'product_batches',
        action: 'create',
        payload: batchRecord as unknown as Record<string, unknown>,
        is_demo: product.is_demo ?? false,
      });

      await recordAuditLog({
        actor_name: params.actorName ?? 'Shop Owner',
        actor_role: 'owner',
        action: 'ADD_PRODUCT_BATCH',
        entity_type: 'product_batches',
        entity_id: batchRecord.batch_id,
        summary: `Added batch ${batchRecord.batch_number} (${params.quantity} ${product.unit}) for ${product.name}`,
        is_demo: product.is_demo ?? false,
      });

      return {...batchRecord, id};
    },
  );
}

export type StockAdjustmentKind = 'damaged' | 'missing' | 'returned' | 'expired';

export async function recordStockAdjustment(params: {
  productId: string;
  batchId?: string;
  kind: StockAdjustmentKind;
  qty: number;
  reason: string;
  actorName?: string;
}): Promise<void> {
  const cleanReason = params.reason.trim();
  if (!cleanReason) {
    throw new Error('A reason is mandatory for stock adjustments.');
  }
  if (!Number.isFinite(params.qty) || params.qty <= 0) {
    throw new Error('Adjustment quantity must be greater than 0.');
  }

  const now = new Date();
  const nowIso = now.toISOString();

  await offlineDb.transaction(
    'rw',
    [
      offlineDb.products,
      offlineDb.product_batches,
      offlineDb.stock_movements,
      offlineDb.sync_queue,
      offlineDb.audit_logs,
    ],
    async () => {
      const product = await offlineDb.products.where('product_id').equals(params.productId).first();
      if (!product || product.id === undefined) {
        throw new Error('Product not found.');
      }

      const isAddition = params.kind === 'returned';
      const qtyDelta = isAddition ? params.qty : -params.qty;
      let targetBatch: ProductBatchRecord | undefined;

      if (params.batchId) {
        targetBatch = await offlineDb.product_batches
          .where('batch_id')
          .equals(params.batchId)
          .first();
      }

      if (targetBatch && targetBatch.id !== undefined) {
        if (!isAddition && targetBatch.qty_available < params.qty) {
          throw new Error(
            `Batch ${targetBatch.batch_number} only has ${targetBatch.qty_available} available.`,
          );
        }
        const nextBatchQty = Number(Math.max(0, targetBatch.qty_available + qtyDelta).toFixed(3));
        await offlineDb.product_batches.update(targetBatch.id, {qty_available: nextBatchQty});
      }

      const allBatches = await offlineDb.product_batches
        .where('product_id')
        .equals(product.product_id)
        .toArray();

      let nextSellableStock: number;
      if (allBatches.length > 0 && targetBatch) {
        nextSellableStock = computeSellableStock(product, allBatches, now).sellableQty;
      } else {
        if (!isAddition && product.stock_qty < params.qty) {
          throw new Error(`Available stock is only ${product.stock_qty} ${product.unit}.`);
        }
        nextSellableStock = Number(Math.max(0, product.stock_qty + qtyDelta).toFixed(3));
      }

      await offlineDb.products.update(product.id, {
        stock_qty: nextSellableStock,
        updated_at: nowIso,
      });

      const movementType = params.kind === 'returned' ? 'return' : params.kind;
      const movementId = createClientTxId();

      await offlineDb.stock_movements.add({
        movement_id: movementId,
        product_id: product.product_id,
        product_name: product.name,
        batch_id: targetBatch?.batch_id,
        type: movementType,
        qty_delta: qtyDelta,
        unit_cost: targetBatch?.purchase_price ?? product.purchase_price,
        reason: `[${params.kind.toUpperCase()}] ${cleanReason}`,
        created_at: nowIso,
        is_demo: product.is_demo ?? false,
      });

      await enqueueSyncMutation({
        entity_type: 'stock_movements',
        action: 'create',
        payload: {
          movement_id: movementId,
          product_id: product.product_id,
          batch_id: targetBatch?.batch_id ?? null,
          adjustment_kind: params.kind,
          qty_delta: qtyDelta,
          reason: cleanReason,
        },
        is_demo: product.is_demo ?? false,
      });

      await recordAuditLog({
        actor_name: params.actorName ?? 'Shop Owner',
        actor_role: 'owner',
        action: 'STOCK_ADJUSTMENT',
        entity_type: 'products',
        entity_id: product.product_id,
        summary: `${params.kind.toUpperCase()} adjustment (${qtyDelta > 0 ? '+' : ''}${qtyDelta} ${product.unit}) on ${product.name}: ${cleanReason}`,
        is_demo: product.is_demo ?? false,
      });
    },
  );
}

/**
 * Customer Returns flow:
 * STRICT RULE: Restocks ONLY items marked 'sellable'.
 * 'damaged' or 'expired' returns are logged separately in product_returns without inflating sellable stock.
 */
export async function recordCustomerReturn(params: {
  productId: string;
  batchId?: string;
  invoiceNumber?: string;
  qty: number;
  condition: 'sellable' | 'damaged' | 'expired';
  refundAmount: number;
  reason: string;
  actorName?: string;
}): Promise<ProductReturnRecord> {
  const cleanReason = params.reason.trim();
  if (!cleanReason) {
    throw new Error('Please enter a return reason.');
  }
  if (!Number.isFinite(params.qty) || params.qty <= 0) {
    throw new Error('Return quantity must be greater than 0.');
  }
  if (!Number.isFinite(params.refundAmount) || params.refundAmount < 0) {
    throw new Error('Refund amount cannot be negative.');
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const shouldRestock = params.condition === 'sellable';

  return await offlineDb.transaction(
    'rw',
    [
      offlineDb.products,
      offlineDb.product_batches,
      offlineDb.product_returns,
      offlineDb.stock_movements,
      offlineDb.sync_queue,
      offlineDb.audit_logs,
    ],
    async () => {
      const product = await offlineDb.products.where('product_id').equals(params.productId).first();
      if (!product || product.id === undefined) {
        throw new Error('Product not found.');
      }

      const returnRecord: ProductReturnRecord = {
        return_id: createClientTxId(),
        product_id: product.product_id,
        product_name: product.name,
        batch_id: params.batchId || undefined,
        invoice_number: params.invoiceNumber?.trim() || undefined,
        qty: params.qty,
        condition: params.condition,
        restocked: shouldRestock,
        refund_amount: params.refundAmount,
        reason: cleanReason,
        created_at: nowIso,
        is_demo: product.is_demo ?? false,
      };

      const id = await offlineDb.product_returns.add(returnRecord);

      if (shouldRestock) {
        // Restock sellable return into selected non-expired batch (or newest non-expired batch) and product stock
        const allBatches = await offlineDb.product_batches
          .where('product_id')
          .equals(product.product_id)
          .toArray();

        let restockedBatchId: string | undefined;
        if (allBatches.length > 0) {
          const targetBatch =
            (params.batchId
              ? allBatches.find((b) => b.batch_id === params.batchId && !isBatchExpired(b.expiry_date, now))
              : undefined) ??
            allBatches
              .filter((b) => !isBatchExpired(b.expiry_date, now))
              .sort((a, b) => b.expiry_date.localeCompare(a.expiry_date))[0];

          if (targetBatch && targetBatch.id !== undefined) {
            await offlineDb.product_batches.update(targetBatch.id, {
              qty_available: Number((targetBatch.qty_available + params.qty).toFixed(3)),
            });
            restockedBatchId = targetBatch.batch_id;
          }
        }

        const refreshedBatches = await offlineDb.product_batches
          .where('product_id')
          .equals(product.product_id)
          .toArray();

        const nextSellable =
          refreshedBatches.length > 0 && restockedBatchId
            ? computeSellableStock(product, refreshedBatches, now).sellableQty
            : Number((product.stock_qty + params.qty).toFixed(3));

        await offlineDb.products.update(product.id, {
          stock_qty: nextSellable,
          updated_at: nowIso,
        });

        await offlineDb.stock_movements.add({
          movement_id: createClientTxId(),
          product_id: product.product_id,
          product_name: product.name,
          batch_id: restockedBatchId,
          type: 'return',
          qty_delta: params.qty,
          unit_cost: product.purchase_price,
          reference_id: returnRecord.return_id,
          reason: `Customer return (SELLABLE — restocked): ${cleanReason}`,
          created_at: nowIso,
          is_demo: product.is_demo ?? false,
        });
      }

      await enqueueSyncMutation({
        entity_type: 'product_returns',
        action: 'create',
        payload: returnRecord as unknown as Record<string, unknown>,
        is_demo: product.is_demo ?? false,
      });

      await recordAuditLog({
        actor_name: params.actorName ?? 'Shop Owner',
        actor_role: 'owner',
        action: 'CUSTOMER_RETURN',
        entity_type: 'product_returns',
        entity_id: returnRecord.return_id,
        summary: `Return of ${params.qty} ${product.unit} ${product.name} (${params.condition.toUpperCase()}, ${
          shouldRestock ? 'restocked' : 'NOT restocked'
        })`,
        is_demo: product.is_demo ?? false,
      });

      return {...returnRecord, id};
    },
  );
}
