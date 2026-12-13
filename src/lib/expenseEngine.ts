import {
  createClientTxId,
  enqueueSyncMutation,
  offlineDb,
  recordAuditLog,
  type ExpenseRecord,
  type TeamRole,
} from '../db/offlineDb';
import {round2} from './posCheckoutEngine';
import {getRolePermissions} from './rbac';
import {syncPendingQueue} from './syncEngine';

export const EXPENSE_CATEGORIES = [
  'Rent',
  'Electricity',
  'Salaries',
  'Transport',
  'Misc',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export async function createOrUpdateExpense(params: {
  existingId?: number;
  category: string;
  description: string;
  amount: number;
  paymentMode: 'cash' | 'upi' | 'bank';
  expenseDate: string;
  actorName: string;
  actorRole: TeamRole;
}): Promise<ExpenseRecord> {
  if (!getRolePermissions(params.actorRole).canManageExpenses) {
    throw new Error('Only Owners or Managers can add or edit business expenses.');
  }

  const cleanCategory = params.category.trim() || 'Misc';
  const cleanDescription = params.description.trim();
  const safeAmount = round2(Number(params.amount));
  const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(params.expenseDate)
    ? params.expenseDate
    : new Date().toISOString().slice(0, 10);

  if (!Number.isFinite(safeAmount) || safeAmount <= 0) {
    throw new Error('Expense amount must be greater than ₹0.');
  }
  if (!cleanDescription) {
    throw new Error('Please enter a short description or note for this expense.');
  }

  const nowIso = new Date().toISOString();

  if (params.existingId !== undefined) {
    const existing = await offlineDb.expenses.get(params.existingId);
    if (!existing) throw new Error('Expense record not found.');

    const updated: ExpenseRecord = {
      ...existing,
      category: cleanCategory,
      description: cleanDescription,
      amount: safeAmount,
      payment_mode: params.paymentMode,
      expense_date: cleanDate,
    };

    await offlineDb.expenses.update(params.existingId, updated);
    await enqueueSyncMutation({
      entity_type: 'expenses',
      action: 'update',
      payload: updated as unknown as Record<string, unknown>,
      is_demo: existing.is_demo ?? false,
    });
    await recordAuditLog({
      actor_name: params.actorName,
      actor_role: params.actorRole,
      action: 'UPDATE_EXPENSE',
      entity_type: 'expenses',
      entity_id: existing.expense_id,
      summary: `Updated ${cleanCategory} expense to ₹${safeAmount.toFixed(2)} (${cleanDescription})`,
      is_demo: existing.is_demo ?? false,
    });

    if (typeof navigator !== 'undefined' && navigator.onLine) {
      void syncPendingQueue().catch(() => {});
    }
    return updated;
  }

  const record: ExpenseRecord = {
    expense_id: createClientTxId(),
    category: cleanCategory,
    description: cleanDescription,
    amount: safeAmount,
    payment_mode: params.paymentMode,
    expense_date: cleanDate,
    created_at: nowIso,
    is_demo: false,
  };

  const id = await offlineDb.expenses.add(record);
  await enqueueSyncMutation({
    entity_type: 'expenses',
    action: 'create',
    payload: record as unknown as Record<string, unknown>,
    is_demo: false,
  });
  await recordAuditLog({
    actor_name: params.actorName,
    actor_role: params.actorRole,
    action: 'CREATE_EXPENSE',
    entity_type: 'expenses',
    entity_id: record.expense_id,
    summary: `Added ${cleanCategory} expense ₹${safeAmount.toFixed(2)} via ${params.paymentMode.toUpperCase()} (${cleanDescription})`,
    is_demo: false,
  });

  if (typeof navigator !== 'undefined' && navigator.onLine) {
    void syncPendingQueue().catch(() => {});
  }
  return {...record, id};
}

export async function deleteExpense(params: {
  expense: ExpenseRecord;
  actorName: string;
  actorRole: TeamRole;
}): Promise<void> {
  if (!getRolePermissions(params.actorRole).canManageExpenses) {
    throw new Error('Only Owners or Managers can delete business expenses.');
  }
  if (params.expense.id === undefined) return;

  await offlineDb.expenses.delete(params.expense.id);
  await enqueueSyncMutation({
    entity_type: 'expenses',
    action: 'delete',
    payload: {expense_id: params.expense.expense_id, category: params.expense.category},
    is_demo: params.expense.is_demo ?? false,
  });
  await recordAuditLog({
    actor_name: params.actorName,
    actor_role: params.actorRole,
    action: 'DELETE_EXPENSE',
    entity_type: 'expenses',
    entity_id: params.expense.expense_id,
    summary: `Deleted ${params.expense.category} expense ₹${params.expense.amount.toFixed(2)}`,
    is_demo: params.expense.is_demo ?? false,
  });
}
