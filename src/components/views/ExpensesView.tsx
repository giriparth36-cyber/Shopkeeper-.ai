import React, {useMemo, useState} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {
  AlertCircle,
  CheckCircle2,
  Edit3,
  Plus,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {offlineDb, type ExpenseRecord, type TeamRole} from '../../db/offlineDb';
import {formatINR, type Language} from '../../i18n';
import {
  createOrUpdateExpense,
  deleteExpense,
  EXPENSE_CATEGORIES,
} from '../../lib/expenseEngine';
import {getRolePermissions} from '../../lib/rbac';
import {RoleRestrictedNotice} from '../rbac/RoleRestrictedNotice';

interface ExpensesViewProps {
  language: Language;
  actorName: string;
  activeRole: TeamRole;
  onGoToPos?: () => void;
}

export const ExpensesView: React.FC<ExpensesViewProps> = ({
  language,
  actorName,
  activeRole,
  onGoToPos,
}) => {
  const isHi = language === 'hi';
  const perms = getRolePermissions(activeRole);

  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Form State (Add / Edit)
  const [editingExpense, setEditingExpense] = useState<ExpenseRecord | null>(null);
  const [category, setCategory] = useState<string>('Rent');
  const [amount, setAmount] = useState('');
  const [paymentMode, setPaymentMode] = useState<'cash' | 'upi' | 'bank'>('upi');
  const [expenseDate, setExpenseDate] = useState(new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const expenses = useLiveQuery(
    () => offlineDb.expenses.orderBy('expense_date').reverse().toArray(),
    [],
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (expenses ?? []).filter((e) => {
      if (categoryFilter !== 'ALL' && e.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        e.category.toLowerCase().includes(q) ||
        e.description.toLowerCase().includes(q) ||
        e.payment_mode.toLowerCase().includes(q) ||
        e.expense_date.includes(q)
      );
    });
  }, [expenses, categoryFilter, searchQuery]);

  const categoryTotals = useMemo(() => {
    const map = new Map<string, number>();
    for (const cat of EXPENSE_CATEGORIES) map.set(cat, 0);
    for (const e of expenses ?? []) {
      map.set(e.category, (map.get(e.category) ?? 0) + e.amount);
    }
    return map;
  }, [expenses]);

  if (!perms.canManageExpenses) {
    return (
      <RoleRestrictedNotice
        language={language}
        activeRole={activeRole}
        featureName={isHi ? 'दुकान खर्च प्रबंधन' : 'Business Expenses'}
        onGoToPos={onGoToPos}
      />
    );
  }

  if (expenses === undefined) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        <div className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      </div>
    );
  }

  const totalAllExpenses = expenses.reduce((s, e) => s + e.amount, 0);
  const thisMonthPrefix = new Date().toISOString().slice(0, 7);
  const thisMonthTotal = expenses
    .filter((e) => e.expense_date.startsWith(thisMonthPrefix))
    .reduce((s, e) => s + e.amount, 0);

  const showNotice = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const resetForm = () => {
    setEditingExpense(null);
    setCategory('Rent');
    setAmount('');
    setPaymentMode('upi');
    setExpenseDate(new Date().toISOString().slice(0, 10));
    setDescription('');
    setError(null);
  };

  const startEdit = (exp: ExpenseRecord) => {
    setEditingExpense(exp);
    setCategory(exp.category);
    setAmount(String(exp.amount));
    setPaymentMode(exp.payment_mode);
    setExpenseDate(exp.expense_date);
    setDescription(exp.description);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const saved = await createOrUpdateExpense({
        existingId: editingExpense?.id,
        category,
        description,
        amount: Number(amount),
        paymentMode,
        expenseDate,
        actorName,
        actorRole: activeRole,
      });
      showNotice(
        editingExpense
          ? isHi
            ? `खर्च अपडेट हुआ (${formatINR(saved.amount)})`
            : `Updated ${saved.category} expense (${formatINR(saved.amount)})`
          : isHi
            ? `नया खर्च दर्ज हुआ (${formatINR(saved.amount)}) — नेट मुनाफा अपडेट हो गया`
            : `Recorded ${saved.category} expense (${formatINR(saved.amount)}) — Net Profit updated.`,
      );
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save expense.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (exp: ExpenseRecord) => {
    try {
      await deleteExpense({expense: exp, actorName, actorRole: activeRole});
      setConfirmDeleteId(null);
      if (editingExpense?.expense_id === exp.expense_id) {
        resetForm();
      }
      showNotice(isHi ? 'खर्च हटाया गया' : `Deleted ${exp.category} expense`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete expense.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight text-[#0F172A]">
          {isHi ? 'दुकान खर्च प्रबंधन (Expenses)' : 'Shop Expenses Manager'}
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          {isHi
            ? 'किराया, बिजली, वेतन, ट्रांसपोर्ट और अन्य खर्च दर्ज करें — सभी खर्च सीधे Net Profit से घटते हैं।'
            : 'Track Rent, Electricity, Salaries, Transport, and Misc overheads. Every expense directly feeds Estimated Net Profit.'}
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-xs text-slate-500">{isHi ? 'कुल खर्च' : 'Total Recorded Expenses'}</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#F59E0B] tabular-nums">
            {formatINR(totalAllExpenses)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-xs text-slate-500">{isHi ? 'इस महीने का खर्च' : 'This Month'}</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#0F172A] tabular-nums">
            {formatINR(thisMonthTotal)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-xs text-slate-500">{isHi ? 'किराया + वेतन' : 'Rent & Salaries'}</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#0F172A] tabular-nums">
            {formatINR((categoryTotals.get('Rent') ?? 0) + (categoryTotals.get('Salaries') ?? 0))}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-xs text-slate-500">{isHi ? 'कुल एंट्री' : 'Expense Entries'}</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#2563EB] tabular-nums">
            {expenses.length}
          </div>
        </div>
      </div>

      {toast && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{toast}</span>
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left: Add / Edit Expense Form */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-5"
        >
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 font-display text-base font-bold text-[#0F172A]">
              <Wallet className="h-4 w-4 text-[#2563EB]" />
              <span>
                {editingExpense
                  ? isHi
                    ? 'खर्च एडिट करें'
                    : 'Edit Expense'
                  : isHi
                    ? 'नया खर्च जोड़ें'
                    : 'Log New Expense'}
              </span>
            </h3>
            {editingExpense && (
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-[#0F172A]"
              >
                <X className="h-3.5 w-3.5" />
                Cancel
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {isHi ? 'कैटेगरी *' : 'Category *'}
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              >
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {isHi ? 'तारीख *' : 'Date *'}
              </label>
              <input
                type="date"
                required
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 px-3 font-mono text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {isHi ? 'राशि (₹) *' : 'Amount (₹) *'}
              </label>
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 px-3 font-mono text-sm tabular-nums focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {isHi ? 'भुगतान माध्यम' : 'Payment Mode'}
              </label>
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as 'cash' | 'upi' | 'bank')}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              >
                <option value="upi">UPI</option>
                <option value="cash">Cash</option>
                <option value="bank">Bank Transfer</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              {isHi ? 'विवरण / नोट्स *' : 'Description / Notes *'}
            </label>
            <input
              type="text"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                isHi
                  ? 'जैसे: दुकान का किराया, बिजली बिल, माल ढुलाई'
                  : 'e.g. Monthly shop rent, BSES bill, tempo freight'
              }
              className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 px-3 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            <span>
              {busy
                ? 'Saving…'
                : editingExpense
                  ? isHi
                    ? 'बदलाव सेव करें'
                    : 'Update Expense'
                  : isHi
                    ? 'खर्च सेव करें'
                    : 'Save Expense'}
            </span>
          </button>
        </form>

        {/* Right: Expenses Ledger & Category Filter */}
        <section className="rounded-2xl border border-slate-200 bg-white lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isHi ? 'खर्च खोजें…' : 'Search expenses…'}
                className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50/70 py-1.5 pr-3 pl-9 text-xs text-[#0F172A] focus:border-[#2563EB] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {['ALL', ...EXPENSE_CATEGORIES].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                    categoryFilter === cat
                      ? 'bg-[#0F172A] text-white'
                      : 'bg-slate-100 text-slate-600 hover:text-[#0F172A]'
                  }`}
                >
                  {cat === 'ALL' ? (isHi ? 'सभी' : 'All') : cat}
                </button>
              ))}
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-slate-500">
              {isHi ? 'कोई खर्च रिकॉर्ड नहीं मिला।' : 'No matching expenses recorded yet.'}
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {filtered.map((exp) => (
                <li
                  key={exp.expense_id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/60"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2">
                      <span className="text-sm font-semibold text-[#0F172A]">{exp.category}</span>
                      <span className="text-xs text-slate-600">{exp.description}</span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-x-2 font-mono text-[11px] text-slate-500">
                      <span>{exp.expense_date}</span>
                      <span>·</span>
                      <span className="uppercase">{exp.payment_mode}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-bold text-[#F59E0B] tabular-nums">
                      -{formatINR(exp.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => startEdit(exp)}
                      aria-label="Edit expense"
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#0F172A]"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    {confirmDeleteId === exp.expense_id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleDelete(exp)}
                          className="rounded-lg bg-red-600 px-2 py-1 text-[11px] font-semibold text-white"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] text-slate-600"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(exp.expense_id)}
                        aria-label="Delete expense"
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};
