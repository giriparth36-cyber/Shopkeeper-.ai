import {
  createClientTxId,
  enqueueSyncMutation,
  offlineDb,
  recordAuditLog,
  type PaymentRecord,
  type ProductBatchRecord,
  type ProductRecord,
  type PurchaseLineSnapshot,
  type PurchaseRecord,
  type SupplierRecord,
} from '../db/offlineDb';
import {computeSellableStock} from './inventoryEngine';
import {round2} from './posCheckoutEngine';
import {syncPendingQueue} from './syncEngine';

export async function createOrUpdateSupplier(params: {
  existingId?: number;
  existingSupplierId?: string;
  name: string;
  contactPerson?: string;
  phone: string;
  gstin?: string;
  address?: string;
  city?: string;
  openingBalance?: number;
  actorName: string;
}): Promise<SupplierRecord> {
  const cleanName = params.name.trim();
  const cleanPhone = params.phone.replace(/\D/g, '');
  if (!cleanName) {
    throw new Error('Supplier name is required.');
  }
  if (cleanPhone.length !== 10) {
    throw new Error('Please enter a valid 10-digit supplier phone number.');
  }

  const cleanGstin = params.gstin?.trim().toUpperCase() || undefined;
  const nowIso = new Date().toISOString();

  if (params.existingId !== undefined && params.existingSupplierId) {
    const existing = await offlineDb.suppliers.get(params.existingId);
    if (!existing) {
      throw new Error('Supplier not found.');
    }

    const updated: SupplierRecord = {
      ...existing,
      name: cleanName,
      contact_person: params.contactPerson?.trim() || undefined,
      phone: cleanPhone,
      gstin: cleanGstin,
      address: params.address?.trim() || undefined,
      city: params.city?.trim() || undefined,
    };

    await offlineDb.suppliers.update(params.existingId, updated);
    await enqueueSyncMutation({
      entity_type: 'suppliers',
      action: 'update',
      payload: updated as unknown as Record<string, unknown>,
      is_demo: existing.is_demo ?? false,
    });
    await recordAuditLog({
      actor_name: params.actorName,
      actor_role: 'owner',
      action: 'UPDATE_SUPPLIER',
      entity_type: 'suppliers',
      entity_id: existing.supplier_id,
      summary: `Updated supplier ${cleanName}`,
      is_demo: existing.is_demo ?? false,
    });

    return updated;
  }

  const opening = round2(Math.max(0, Number(params.openingBalance ?? 0) || 0));
  const record: SupplierRecord = {
    supplier_id: createClientTxId(),
    name: cleanName,
    contact_person: params.contactPerson?.trim() || undefined,
    phone: cleanPhone,
    gstin: cleanGstin,
    address: params.address?.trim() || undefined,
    city: params.city?.trim() || undefined,
    opening_balance: opening,
    balance_payable: opening,
    created_at: nowIso,
    is_demo: false,
  };

  const id = await offlineDb.suppliers.add(record);
  await enqueueSyncMutation({
    entity_type: 'suppliers',
    action: 'create',
    payload: record as unknown as Record<string, unknown>,
    is_demo: false,
  });
  await recordAuditLog({
    actor_name: params.actorName,
    actor_role: 'owner',
    action: 'CREATE_SUPPLIER',
    entity_type: 'suppliers',
    entity_id: record.supplier_id,
    summary: `Added supplier ${cleanName} (Opening balance ₹${opening.toFixed(2)})`,
    is_demo: false,
  });

  if (typeof navigator !== 'undefined' && navigator.onLine) {
    void syncPendingQueue().catch(() => {});
  }

  return {...record, id};
}

export async function deleteSupplier(supplier: SupplierRecord, actorName: string): Promise<void> {
  if (supplier.id === undefined) return;
  await offlineDb.suppliers.delete(supplier.id);
  await enqueueSyncMutation({
    entity_type: 'suppliers',
    action: 'delete',
    payload: {supplier_id: supplier.supplier_id, name: supplier.name},
    is_demo: supplier.is_demo ?? false,
  });
  await recordAuditLog({
    actor_name: actorName,
    actor_role: 'owner',
    action: 'DELETE_SUPPLIER',
    entity_type: 'suppliers',
    entity_id: supplier.supplier_id,
    summary: `Removed supplier ${supplier.name}`,
    is_demo: supplier.is_demo ?? false,
  });
}

export async function recordSupplierPayment(params: {
  supplierId: string;
  amount: number;
  mode: 'cash' | 'upi' | 'bank';
  reference?: string;
  notes?: string;
  actorName: string;
}): Promise<{payment: PaymentRecord; remainingPayable: number}> {
  const payAmt = round2(params.amount);
  if (!Number.isFinite(payAmt) || payAmt <= 0) {
    throw new Error('Payment amount must be greater than ₹0.');
  }

  const nowIso = new Date().toISOString();

  const res = await offlineDb.transaction(
    'rw',
    [offlineDb.suppliers, offlineDb.payments, offlineDb.sync_queue, offlineDb.audit_logs],
    async () => {
      const supplier = await offlineDb.suppliers
        .where('supplier_id')
        .equals(params.supplierId)
        .first();
      if (!supplier || supplier.id === undefined) {
        throw new Error('Supplier not found.');
      }

      const remainingPayable = round2(Math.max(0, supplier.balance_payable - payAmt));
      await offlineDb.suppliers.update(supplier.id, {
        balance_payable: remainingPayable,
      });

      const payment: PaymentRecord = {
        payment_id: createClientTxId(),
        party_type: 'supplier',
        party_id: supplier.supplier_id,
        party_name: supplier.name,
        direction: 'out',
        amount: payAmt,
        mode: params.mode,
        reference: params.reference?.trim() || undefined,
        notes: params.notes?.trim() || `Supplier payment to ${supplier.name}`,
        created_at: nowIso,
        is_demo: supplier.is_demo ?? false,
      };

      const id = await offlineDb.payments.add(payment);

      await enqueueSyncMutation({
        entity_type: 'payments',
        action: 'create',
        payload: {
          ...payment,
          remaining_payable: remainingPayable,
        } as unknown as Record<string, unknown>,
        is_demo: supplier.is_demo ?? false,
      });

      await enqueueSyncMutation({
        entity_type: 'suppliers',
        action: 'update',
        payload: {
          supplier_id: supplier.supplier_id,
          name: supplier.name,
          balance_payable: remainingPayable,
        },
        is_demo: supplier.is_demo ?? false,
      });

      await recordAuditLog({
        actor_name: params.actorName,
        actor_role: 'owner',
        action: 'SUPPLIER_PAYMENT',
        entity_type: 'suppliers',
        entity_id: supplier.supplier_id,
        summary: `Paid ₹${payAmt.toFixed(2)} (${params.mode.toUpperCase()}) to ${supplier.name} · Remaining ₹${remainingPayable.toFixed(2)}`,
        is_demo: supplier.is_demo ?? false,
      });

      return {payment: {...payment, id}, remainingPayable};
    },
  );

  if (typeof navigator !== 'undefined' && navigator.onLine) {
    void syncPendingQueue().catch(() => {});
  }

  return res;
}

export interface PurchaseLineInput {
  /** Existing Dexie product_id, or 'NEW' to auto-create a product */
  product_id: string;
  product_name: string;
  selling_price?: number;
  unit?: string;
  category?: string;
  qty: number;
  purchase_price: number;
  discount_amount: number;
  gst_rate: number;
  batch_number?: string;
  mfg_date?: string;
  expiry_date?: string;
}

export interface SavePurchaseParams {
  businessId: string;
  supplierId?: string;
  newSupplierName?: string;
  invoiceNumber: string;
  invoiceDate: string;
  paidAmount: number;
  paymentMode?: 'cash' | 'upi' | 'bank';
  notes?: string;
  source: 'manual' | 'ai_ocr';
  linkedOcrId?: string;
  lines: PurchaseLineInput[];
  actorName: string;
}

export function calculatePurchaseTotals(lines: PurchaseLineInput[]) {
  let subtotal = 0;
  let totalDiscount = 0;
  let gstAmount = 0;

  for (const line of lines) {
    const qty = Math.max(0, Number(line.qty) || 0);
    const rate = Math.max(0, Number(line.purchase_price) || 0);
    const gross = round2(qty * rate);
    const disc = round2(Math.min(gross, Math.max(0, Number(line.discount_amount) || 0)));
    const taxable = round2(gross - disc);
    const tax = round2((taxable * Math.max(0, Number(line.gst_rate) || 0)) / 100);
    subtotal += gross;
    totalDiscount += disc;
    gstAmount += tax;
  }

  subtotal = round2(subtotal);
  totalDiscount = round2(totalDiscount);
  gstAmount = round2(gstAmount);
  const grandTotal = round2(subtotal - totalDiscount + gstAmount);

  return {subtotal, totalDiscount, gstAmount, grandTotal};
}

/**
 * Atomic Purchase Save:
 * - Auto-creates supplier if newSupplierName provided from AI OCR
 * - Auto-creates new products if marked 'NEW'
 * - Increases product stock, creates/updates product_batches, updates supplier balance_payable
 * - Logs stock_movements ('purchase'), records initial payment if paidAmount > 0, queues to sync_queue
 */
export async function savePurchaseTransaction(params: SavePurchaseParams): Promise<PurchaseRecord> {
  const cleanInvoice = params.invoiceNumber.trim();
  if (!cleanInvoice) {
    throw new Error('Supplier invoice number is required.');
  }
  const validLines = params.lines.filter(
    (l) => l.product_name.trim() && Number(l.qty) > 0 && Number(l.purchase_price) >= 0,
  );
  if (validLines.length === 0) {
    throw new Error('Add at least one valid purchase line item with quantity > 0.');
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const totals = calculatePurchaseTotals(validLines);
  const safePaid = round2(Math.min(totals.grandTotal, Math.max(0, Number(params.paidAmount) || 0)));
  const unpaidBalance = round2(Math.max(0, totals.grandTotal - safePaid));
  const paymentStatus: 'paid' | 'partial' | 'unpaid' =
    unpaidBalance <= 0.01 ? 'paid' : safePaid > 0 ? 'partial' : 'unpaid';

  const purchaseRecord = await offlineDb.transaction(
    'rw',
    [
      offlineDb.suppliers,
      offlineDb.products,
      offlineDb.product_batches,
      offlineDb.purchases,
      offlineDb.payments,
      offlineDb.stock_movements,
      offlineDb.pending_ocr_bills,
      offlineDb.sync_queue,
      offlineDb.audit_logs,
    ],
    async () => {
      // 1. Resolve or auto-create Supplier
      let supplier: SupplierRecord | undefined;
      if (params.supplierId) {
        supplier = await offlineDb.suppliers
          .where('supplier_id')
          .equals(params.supplierId)
          .first();
      }
      if (!supplier && params.newSupplierName?.trim()) {
        const cleanSupName = params.newSupplierName.trim();
        const existingByName = (await offlineDb.suppliers.toArray()).find(
          (s) => s.name.toLowerCase() === cleanSupName.toLowerCase(),
        );
        if (existingByName) {
          supplier = existingByName;
        } else {
          const newSup: SupplierRecord = {
            supplier_id: createClientTxId(),
            name: cleanSupName,
            phone: '0000000000',
            balance_payable: 0,
            opening_balance: 0,
            created_at: nowIso,
            is_demo: false,
          };
          const supId = await offlineDb.suppliers.add(newSup);
          supplier = {...newSup, id: supId};
          await enqueueSyncMutation({
            entity_type: 'suppliers',
            action: 'create',
            payload: newSup as unknown as Record<string, unknown>,
            is_demo: false,
          });
        }
      }

      if (!supplier || supplier.id === undefined) {
        throw new Error('Please select or enter a Supplier before saving the purchase.');
      }

      const isDemo = Boolean(supplier.is_demo);
      const purchaseId = createClientTxId();
      const lineSnapshots: PurchaseLineSnapshot[] = [];

      // 2. Process every purchase line item
      for (const line of validLines) {
        const qty = Number(Number(line.qty).toFixed(3));
        const rate = round2(Number(line.purchase_price));
        const gross = round2(qty * rate);
        const disc = round2(Math.min(gross, Math.max(0, Number(line.discount_amount) || 0)));
        const taxable = round2(gross - disc);
        const gstRate = Math.max(0, Number(line.gst_rate) || 0);
        const lineTax = round2((taxable * gstRate) / 100);
        const lineTotal = round2(taxable + lineTax);

        let product: ProductRecord | undefined;
        if (line.product_id && line.product_id !== 'NEW') {
          product = await offlineDb.products.where('product_id').equals(line.product_id).first();
        }

        // Auto-create new product if marked NEW
        if (!product) {
          const autoSku = `PUR-${Date.now().toString(36).toUpperCase().slice(-5)}-${Math.random()
            .toString(36)
            .slice(2, 5)
            .toUpperCase()}`;
          const sellingPrice =
            line.selling_price && line.selling_price > 0
              ? round2(line.selling_price)
              : round2(rate * 1.15);

          const newProd: ProductRecord = {
            product_id: createClientTxId(),
            business_id: params.businessId,
            sku: autoSku,
            name: line.product_name.trim(),
            category: line.category?.trim() || 'General',
            unit: line.unit?.trim() || 'Piece',
            purchase_price: rate,
            selling_price: sellingPrice,
            mrp: round2(Math.max(sellingPrice, rate * 1.2)),
            gst_rate: gstRate,
            supplier_id: supplier.supplier_id,
            mfg_date: line.mfg_date || undefined,
            expiry_date: line.expiry_date || undefined,
            stock_qty: 0,
            min_stock_alert: 5,
            updated_at: nowIso,
            is_demo: isDemo,
          };

          const prodId = await offlineDb.products.add(newProd);
          product = {...newProd, id: prodId};
          await enqueueSyncMutation({
            entity_type: 'products',
            action: 'create',
            payload: newProd as unknown as Record<string, unknown>,
            is_demo: isDemo,
          });
        }

        if (product.id === undefined) continue;

        let touchedBatchId: string | undefined;
        const cleanBatchNo = line.batch_number?.trim().toUpperCase();
        const hasBatchInfo = Boolean(cleanBatchNo || line.expiry_date);

        if (hasBatchInfo) {
          const finalBatchNo = cleanBatchNo || `B-${cleanInvoice.slice(-4).toUpperCase()}`;
          const finalExpiry =
            line.expiry_date ||
            new Date(now.getFullYear() + 1, now.getMonth(), now.getDate())
              .toISOString()
              .slice(0, 10);

          const existingBatches = await offlineDb.product_batches
            .where('product_id')
            .equals(product.product_id)
            .toArray();

          const matchingBatch = existingBatches.find(
            (b) => b.batch_number.toUpperCase() === finalBatchNo,
          );

          if (matchingBatch && matchingBatch.id !== undefined) {
            const nextBatchQty = Number((matchingBatch.qty_available + qty).toFixed(3));
            await offlineDb.product_batches.update(matchingBatch.id, {
              qty_available: nextBatchQty,
              initial_qty: Number(((matchingBatch.initial_qty ?? matchingBatch.qty_available) + qty).toFixed(3)),
              purchase_price: rate,
              mfg_date: line.mfg_date || matchingBatch.mfg_date,
              expiry_date: finalExpiry,
            });
            touchedBatchId = matchingBatch.batch_id;
            await enqueueSyncMutation({
              entity_type: 'product_batches',
              action: 'update',
              payload: {
                batch_id: matchingBatch.batch_id,
                product_id: product.product_id,
                batch_number: finalBatchNo,
                qty_available: nextBatchQty,
                purchase_price: rate,
                expiry_date: finalExpiry,
              },
              is_demo: isDemo,
            });
          } else {
            const newBatch: ProductBatchRecord = {
              batch_id: createClientTxId(),
              product_id: product.product_id,
              product_name: product.name,
              batch_number: finalBatchNo,
              mfg_date: line.mfg_date || undefined,
              expiry_date: finalExpiry,
              initial_qty: qty,
              qty_available: qty,
              purchase_price: rate,
              mrp: product.mrp,
              created_at: nowIso,
              is_demo: isDemo,
            };
            await offlineDb.product_batches.add(newBatch);
            touchedBatchId = newBatch.batch_id;
            await enqueueSyncMutation({
              entity_type: 'product_batches',
              action: 'create',
              payload: newBatch as unknown as Record<string, unknown>,
              is_demo: isDemo,
            });
          }
        }

        // Recalculate product stock accurately (respecting expired batch exclusion)
        const refreshedBatches = await offlineDb.product_batches
          .where('product_id')
          .equals(product.product_id)
          .toArray();

        const nextStockQty =
          refreshedBatches.length > 0 && hasBatchInfo
            ? computeSellableStock(product, refreshedBatches, now).sellableQty
            : Number((product.stock_qty + qty).toFixed(3));

        await offlineDb.products.update(product.id, {
          stock_qty: nextStockQty,
          purchase_price: rate,
          supplier_id: supplier.supplier_id,
          updated_at: nowIso,
        });

        await offlineDb.stock_movements.add({
          movement_id: createClientTxId(),
          product_id: product.product_id,
          product_name: product.name,
          batch_id: touchedBatchId,
          type: 'purchase',
          qty_delta: qty,
          unit_cost: rate,
          reference_id: cleanInvoice,
          reason: `${params.source === 'ai_ocr' ? 'AI OCR' : 'Manual'} Purchase ${cleanInvoice} (${supplier.name})`,
          created_at: nowIso,
          is_demo: isDemo,
        });

        lineSnapshots.push({
          product_id: product.product_id,
          product_name: product.name,
          qty,
          purchase_price: rate,
          discount_amount: disc,
          gst_rate: gstRate,
          batch_number: cleanBatchNo,
          mfg_date: line.mfg_date || undefined,
          expiry_date: line.expiry_date || undefined,
          line_total: lineTotal,
        });
      }

      // 3. Update Supplier Balance Payable
      const nextSupplierBalance = round2(supplier.balance_payable + unpaidBalance);
      await offlineDb.suppliers.update(supplier.id, {
        balance_payable: nextSupplierBalance,
      });

      // 4. Save Purchase Header
      const purchase: PurchaseRecord = {
        purchase_id: purchaseId,
        supplier_id: supplier.supplier_id,
        supplier_name: supplier.name,
        invoice_number: cleanInvoice,
        invoice_date: params.invoiceDate || nowIso.slice(0, 10),
        subtotal: totals.subtotal,
        discount_amount: totals.totalDiscount,
        gst_amount: totals.gstAmount,
        total_amount: totals.grandTotal,
        paid_amount: safePaid,
        payment_status: paymentStatus,
        source: params.source,
        notes: params.notes?.trim() || undefined,
        items: lineSnapshots,
        created_at: nowIso,
        is_demo: isDemo,
      };

      const savedId = await offlineDb.purchases.add(purchase);

      // 5. Record upfront supplier payment if paidAmount > 0
      if (safePaid > 0) {
        const payRec: PaymentRecord = {
          payment_id: createClientTxId(),
          party_type: 'supplier',
          party_id: supplier.supplier_id,
          party_name: supplier.name,
          direction: 'out',
          amount: safePaid,
          mode: params.paymentMode ?? 'bank',
          reference: cleanInvoice,
          notes: `Purchase invoice ${cleanInvoice} upfront payment`,
          created_at: nowIso,
          is_demo: isDemo,
        };
        await offlineDb.payments.add(payRec);
        await enqueueSyncMutation({
          entity_type: 'payments',
          action: 'create',
          payload: payRec as unknown as Record<string, unknown>,
          is_demo: isDemo,
        });
      }

      // 6. Mark linked pending_ocr_bills entry as imported if applicable
      if (params.linkedOcrId) {
        const ocrRow = await offlineDb.pending_ocr_bills
          .where('ocr_id')
          .equals(params.linkedOcrId)
          .first();
        if (ocrRow?.id !== undefined) {
          await offlineDb.pending_ocr_bills.update(ocrRow.id, {
            status: 'imported',
            supplier_name: supplier.name,
            invoice_number: cleanInvoice,
            extracted_items_count: lineSnapshots.length,
            estimated_total: totals.grandTotal,
          });
        }
      }

      // 7. Queue purchase & supplier sync mutations
      await enqueueSyncMutation({
        entity_type: 'purchases',
        action: 'create',
        payload: {
          ...purchase,
          business_id: params.businessId,
        } as unknown as Record<string, unknown>,
        is_demo: isDemo,
      });

      await enqueueSyncMutation({
        entity_type: 'suppliers',
        action: 'update',
        payload: {
          supplier_id: supplier.supplier_id,
          name: supplier.name,
          balance_payable: nextSupplierBalance,
        },
        is_demo: isDemo,
      });

      await recordAuditLog({
        actor_name: params.actorName,
        actor_role: 'owner',
        action: params.source === 'ai_ocr' ? 'AI_OCR_PURCHASE_IMPORT' : 'CREATE_PURCHASE',
        entity_type: 'purchases',
        entity_id: purchaseId,
        summary: `Saved purchase ${cleanInvoice} from ${supplier.name} (${lineSnapshots.length} items, ₹${totals.grandTotal.toFixed(2)})`,
        is_demo: isDemo,
      });

      return {...purchase, id: savedId};
    },
  );

  if (typeof navigator !== 'undefined' && navigator.onLine) {
    void syncPendingQueue().catch(() => {});
  }

  return purchaseRecord;
}
