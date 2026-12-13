import React, { useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import type { TransactionRecord } from '../types/finance';
import {
  calculateFinancialSummary,
  formatCentavos,
  parsePesoToCentavos,
} from '../utils/financeMath';
import { formatDisplayDate, getManilaMonthRange, isValidISODate } from '../utils/manilaDate';
import { ConfirmModal } from './ConfirmModal';

interface ExpensesViewProps {
  onEditTransaction: (tx: TransactionRecord) => void;
}

type ExpenseSort = 'newest' | 'oldest' | 'highest';

export function ExpensesView({ onEditTransaction }: ExpensesViewProps) {
  const {
    transactions,
    expenseCategories,
    todayIso,
    addTransaction,
    deleteTransaction,
    addCustomCategory,
    registerAmountTarget,
    unregisterAmountTarget,
    focusAmountTarget,
  } = useFinance();

  // Fast entry form
  const [description, setDescription] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [date, setDate] = useState(todayIso);
  const [category, setCategory] = useState(expenseCategories[0]?.name ?? 'Food & Dining');
  const [notes, setNotes] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [showNewCat, setShowNewCat] = useState(false);
  const [formError, setFormError] = useState('');

  // Search, filters, sort
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [specificDate, setSpecificDate] = useState('');
  const [sortOrder, setSortOrder] = useState<ExpenseSort>('newest');
  const [deletingTx, setDeletingTx] = useState<TransactionRecord | null>(null);

  useEffect(() => {
    registerAmountTarget({
      id: 'expense-inline-form',
      label: 'Expense Amount',
      priority: 1,
      setAmount: (val) => setAmountStr(val),
    });
    return () => unregisterAmountTarget('expense-inline-form');
  }, [registerAmountTarget, unregisterAmountTarget]);

  const monthRange = useMemo(() => getManilaMonthRange(todayIso), [todayIso]);
  const summary = useMemo(
    () => calculateFinancialSummary(transactions, monthRange, todayIso),
    [transactions, monthRange, todayIso]
  );

  const filteredExpenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = transactions.filter((t) => {
      if (t.type !== 'expense') return false;
      if (categoryFilter !== 'ALL' && t.category !== categoryFilter) return false;
      if (specificDate && t.date !== specificDate) return false;
      if (q) {
        const hay = `${t.description} ${t.category} ${t.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      switch (sortOrder) {
        case 'newest':
          return b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt);
        case 'oldest':
          return a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt);
        case 'highest':
          return b.amountCentavos - a.amountCentavos || b.date.localeCompare(a.date);
      }
    });
  }, [transactions, categoryFilter, specificDate, search, sortOrder]);

  const filteredTotalCentavos = useMemo(
    () => filteredExpenses.reduce((s, t) => s + t.amountCentavos, 0),
    [filteredExpenses]
  );

  const handleAddCategory = () => {
    const res = addCustomCategory(newCategory, 'expense');
    if (!res.ok) {
      setFormError(res.error ?? 'Invalid category name.');
      return;
    }
    setCategory(newCategory.trim());
    setNewCategory('');
    setShowNewCat(false);
    setFormError('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const desc = description.trim();
    if (!desc) {
      setFormError('Please enter an expense description.');
      return;
    }

    const centavos = parsePesoToCentavos(amountStr);
    if (centavos === null) {
      setFormError('Please enter a valid positive amount in ₱.');
      return;
    }

    if (!isValidISODate(date)) {
      setFormError('Please choose a valid expense date.');
      return;
    }

    if (!category.trim()) {
      setFormError('Please select a category.');
      return;
    }

    addTransaction({
      type: 'expense',
      description: desc,
      amountCentavos: centavos,
      date,
      category,
      notes,
    });

    setDescription('');
    setAmountStr('');
    setNotes('');
  };

  return (
    <div className="space-y-6">
      {/* Daily, Weekly, Monthly Expense Totals */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Daily Expenses (Today)
          </p>
          <p
            data-testid="exp-daily-total"
            className="mt-2 font-mono-num text-2xl font-bold text-rose-700 dark:text-rose-400"
          >
            {formatCentavos(summary.dailyExpenseCentavos)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Weekly Expenses
          </p>
          <p
            data-testid="exp-weekly-total"
            className="mt-2 font-mono-num text-2xl font-bold text-slate-900 dark:text-white"
          >
            {formatCentavos(summary.weeklyExpenseCentavos)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Monthly Expenses
          </p>
          <p
            data-testid="exp-monthly-total"
            className="mt-2 font-mono-num text-2xl font-bold text-slate-900 dark:text-white"
          >
            {formatCentavos(summary.monthlyExpenseCentavos)}
          </p>
        </div>
      </div>

      {/* Quick Expense Entry Form */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
          Record Expense
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Each expense is assigned strictly to the date you pick.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {formError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300"
            >
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label
                htmlFor="exp-desc"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Expense Name / Short Description *
              </label>
              <input
                id="exp-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. Lunch, Coffee, Gasoline"
                className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label
                htmlFor="exp-amount"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Amount (₱) *
              </label>
              <input
                id="exp-amount"
                type="text"
                inputMode="decimal"
                value={amountStr}
                onFocus={() => focusAmountTarget('expense-inline-form')}
                onChange={(e) => setAmountStr(e.target.value)}
                placeholder="0.00"
                className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label
                htmlFor="exp-date"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Date of Expense *
              </label>
              <input
                id="exp-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="exp-category"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Category *
                </label>
                <button
                  type="button"
                  onClick={() => setShowNewCat((v) => !v)}
                  className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline"
                >
                  {showNewCat ? 'Cancel' : '+ Custom'}
                </button>
              </div>
              {showNewCat ? (
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    placeholder="Category name"
                    aria-label="New expense category"
                    className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={handleAddCategory}
                    className="px-3 py-2 rounded-lg bg-slate-900 dark:bg-slate-700 text-white text-xs font-medium"
                  >
                    Add
                  </button>
                </div>
              ) : (
                <select
                  id="exp-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                >
                  {expenseCategories.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end gap-4">
            <div className="flex-1">
              <label
                htmlFor="exp-notes"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Notes (Optional)
              </label>
              <input
                id="exp-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Merchant, payment method, or details"
                className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Add Expense</span>
            </button>
          </div>
        </form>
      </section>

      {/* Expense Filter & List */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search description..."
              aria-label="Search expenses"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter expenses by category"
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
          >
            <option value="ALL">All Categories</option>
            {expenseCategories.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2">
            <input
              type="date"
              value={specificDate}
              onChange={(e) => setSpecificDate(e.target.value)}
              aria-label="Filter expenses by specific date"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num text-slate-900 dark:text-white"
            />
            {specificDate && (
              <button
                type="button"
                onClick={() => setSpecificDate('')}
                className="text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white whitespace-nowrap"
              >
                Clear
              </button>
            )}
          </div>

          <select
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as ExpenseSort)}
            aria-label="Sort expenses"
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
          >
            <option value="newest">Sort: Newest First</option>
            <option value="oldest">Sort: Oldest First</option>
            <option value="highest">Sort: Highest Amount</option>
          </select>
        </div>

        <div className="py-3 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>
            Showing {filteredExpenses.length}{' '}
            {filteredExpenses.length === 1 ? 'expense' : 'expenses'}
          </span>
          <span className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">
            Subtotal: {formatCentavos(filteredTotalCentavos)}
          </span>
        </div>

        {filteredExpenses.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No matching expenses
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Record a new expense above or clear your active search and date filters.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 pr-4">Date</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 pl-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {filteredExpenses.map((tx) => (
                  <tr
                    key={tx.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 pr-4 font-mono-num text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {formatDisplayDate(tx.date)}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900 dark:text-white">
                        {tx.description}
                        {tx.linkedDeliveryId && (
                          <span className="ml-2 text-xs font-normal text-orange-600 dark:text-orange-400">
                            · Linked to Shopee Delivery
                          </span>
                        )}
                      </p>
                      {tx.notes && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {tx.notes}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {tx.category}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-rose-700 dark:text-rose-400 whitespace-nowrap">
                      {formatCentavos(-tx.amountCentavos, { showSign: true })}
                    </td>
                    <td className="py-3 pl-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEditTransaction(tx)}
                          aria-label={`Edit '${tx.description}'`}
                          className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingTx(tx)}
                          aria-label={`Delete '${tx.description}'`}
                          className="p-1.5 rounded-md text-slate-500 hover:text-red-600 hover:bg-red-50 dark:text-slate-400 dark:hover:text-red-400 dark:hover:bg-red-950/50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmModal
        isOpen={deletingTx !== null}
        title="Delete Expense"
        message={
          deletingTx
            ? `Remove "${deletingTx.description}" (${formatCentavos(
                deletingTx.amountCentavos
              )})?${
                deletingTx.linkedDeliveryId
                  ? ' This expense will also be unlinked from its Shopee delivery record.'
                  : ''
              }`
            : ''
        }
        onClose={() => setDeletingTx(null)}
        actions={[
          { label: 'Cancel', variant: 'secondary', onClick: () => setDeletingTx(null) },
          {
            label: 'Delete Expense',
            variant: 'danger',
            onClick: () => {
              if (deletingTx) deleteTransaction(deletingTx.id);
              setDeletingTx(null);
            },
          },
        ]}
      />
    </div>
  );
}
