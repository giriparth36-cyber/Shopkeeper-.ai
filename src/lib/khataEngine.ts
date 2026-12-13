import {
  createClientTxId,
  enqueueSyncMutation,
  offlineDb,
  recordAuditLog,
  type CustomerRecord,
  type PaymentRecord,
} from '../db/offlineDb';
import {round2} from './posCheckoutEngine';
import {syncPendingQueue} from './syncEngine';

export async function createOrUpdateCustomer(params: {
  existingId?: number;
  existingCustomerId?: string;
  name: string;
  phone: string;
  address?: string;
  creditLimit?: number;
  openingBalance?: number;
  actorName: string;
}): Promise<CustomerRecord> {
  const cleanName = params.name.trim();
  const cleanPhone = params.phone.replace(/\D/g, '');
  if (!cleanName) {
    throw new Error('Customer name is required.');
  }
  if (cleanPhone.length !== 10) {
    throw new Error('Please enter a valid 10-digit Indian mobile number.');
  }

  const nowIso = new Date().toISOString();

  if (params.existingId !== undefined && params.existingCustomerId) {
    const existing = await offlineDb.customers.get(params.existingId);
    if (!existing) {
      throw new Error('Customer record not found.');
    }

    const updated: CustomerRecord = {
      ...existing,
      name: cleanName,
      phone: cleanPhone,
      address: params.address?.trim() || undefined,
      credit_limit:
        params.creditLimit !== undefined && Number.isFinite(params.creditLimit)
          ? Math.max(0, params.creditLimit)
          : existing.credit_limit,
    };

    await offlineDb.customers.update(params.existingId, updated);
    await enqueueSyncMutation({
      entity_type: 'customers',
      action: 'update',
      payload: updated as unknown as Record<string, unknown>,
      is_demo: existing.is_demo ?? false,
    });
    await recordAuditLog({
      actor_name: params.actorName,
      actor_role: 'owner',
      action: 'UPDATE_CUSTOMER',
      entity_type: 'customers',
      entity_id: existing.customer_id,
      summary: `Updated Khata customer ${cleanName} (${cleanPhone})`,
      is_demo: existing.is_demo ?? false,
    });

    return updated;
  }

  const record: CustomerRecord = {
    customer_id: createClientTxId(),
    name: cleanName,
    phone: cleanPhone,
    address: params.address?.trim() || undefined,
    khata_balance: round2(Math.max(0, params.openingBalance ?? 0)),
    credit_limit:
      params.creditLimit !== undefined && Number.isFinite(params.creditLimit)
        ? Math.max(0, params.creditLimit)
        : 5000,
    last_tx_at: nowIso,
    created_at: nowIso,
    is_demo: false,
  };

  const id = await offlineDb.customers.add(record);
  await enqueueSyncMutation({
    entity_type: 'customers',
    action: 'create',
    payload: record as unknown as Record<string, unknown>,
    is_demo: false,
  });
  await recordAuditLog({
    actor_name: params.actorName,
    actor_role: 'owner',
    action: 'CREATE_CUSTOMER',
    entity_type: 'customers',
    entity_id: record.customer_id,
    summary: `Added Khata customer ${cleanName} (${cleanPhone})`,
    is_demo: false,
  });

  if (typeof navigator !== 'undefined' && navigator.onLine) {
    void syncPendingQueue().catch(() => {});
  }

  return {...record, id};
}

export async function recordKhataSettlement(params: {
  customerId: string;
  amount: number;
  mode: 'cash' | 'upi' | 'card';
  reference?: string;
  notes?: string;
  actorName: string;
}): Promise<{payment: PaymentRecord; remainingBalance: number}> {
  const settleAmount = round2(params.amount);
  if (!Number.isFinite(settleAmount) || settleAmount <= 0) {
    throw new Error('Settlement amount must be greater than ₹0.');
  }

  const nowIso = new Date().toISOString();

  const result = await offlineDb.transaction(
    'rw',
    [offlineDb.customers, offlineDb.payments, offlineDb.sync_queue, offlineDb.audit_logs],
    async () => {
      const customer = await offlineDb.customers
        .where('customer_id')
        .equals(params.customerId)
        .first();

      if (!customer || customer.id === undefined) {
        throw new Error('Customer not found.');
      }
      if (settleAmount > customer.khata_balance + 0.01) {
        throw new Error(
          `Settlement ₹${settleAmount.toFixed(2)} exceeds pending Udhaar balance of ₹${customer.khata_balance.toFixed(2)}.`,
        );
      }

      const remainingBalance = round2(Math.max(0, customer.khata_balance - settleAmount));
      await offlineDb.customers.update(customer.id, {
        khata_balance: remainingBalance,
        last_tx_at: nowIso,
      });

      const payment: PaymentRecord = {
        payment_id: createClientTxId(),
        party_type: 'customer',
        party_id: customer.customer_id,
        party_name: customer.name,
        direction: 'in',
        amount: settleAmount,
        mode: params.mode,
        reference: params.reference?.trim() || undefined,
        notes:
          params.notes?.trim() ||
          (remainingBalance === 0 ? 'Full Khata settlement' : 'Partial Khata settlement'),
        created_at: nowIso,
        is_demo: customer.is_demo ?? false,
      };

      const payId = await offlineDb.payments.add(payment);

      await enqueueSyncMutation({
        entity_type: 'payments',
        action: 'create',
        payload: {
          ...payment,
          remaining_balance: remainingBalance,
        } as unknown as Record<string, unknown>,
        is_demo: customer.is_demo ?? false,
      });

      await enqueueSyncMutation({
        entity_type: 'customers',
        action: 'update',
        payload: {
          customer_id: customer.customer_id,
          name: customer.name,
          phone: customer.phone,
          khata_balance: remainingBalance,
          last_tx_at: nowIso,
        },
        is_demo: customer.is_demo ?? false,
      });

      await recordAuditLog({
        actor_name: params.actorName,
        actor_role: 'owner',
        action: 'KHATA_SETTLEMENT',
        entity_type: 'customers',
        entity_id: customer.customer_id,
        summary: `Received ₹${settleAmount.toFixed(2)} (${params.mode.toUpperCase()}) from ${customer.name} · Remaining Udhaar ₹${remainingBalance.toFixed(2)}`,
        is_demo: customer.is_demo ?? false,
      });

      return {payment: {...payment, id: payId}, remainingBalance};
    },
  );

  if (typeof navigator !== 'undefined' && navigator.onLine) {
    void syncPendingQueue().catch(() => {});
  }

  return result;
}
