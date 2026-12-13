import React, { useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import type { TransactionRecord } from '../types/finance';
import { formatCentavos, parsePesoToCentavos } from '../utils/financeMath';
import {
  formatDisplayDate,
  getManilaMonthRange,
  getManilaWeekRange,
  isDateInRange,
  isValidISODate,
} from '../utils/manilaDate';
import { ConfirmModal } from './ConfirmModal';

interface IncomeViewProps {
  onEditTransaction: (tx: TransactionRecord) => void;
}

type IncomePeriodFilter = 'all' | 'day' | 'week' | 'month';

export function IncomeView({ onEditTransaction }: IncomeViewProps) {
  const {
    transactions,
    incomeCategories,
    todayIso,
    addTransaction,
    deleteTransaction,
    addCustomCategory,
    registerAmountTarget,
    unregisterAmountTarget,
    focusAmountTarget,
  } = useFinance();

  // Quick inline income form state
  const [description, setDescription] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [date, setDate] = useState(todayIso);
  const [category, setCategory] = useState(incomeCategories[0]?.name ?? 'Monthly Salary');
  const [notes, setNotes] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [showNewCat, setShowNewCat] = useState(false);
  const [formError, setFormError] = useState('');

  // List filters
  const [period, setPeriod] = useState<IncomePeriodFilter>('month');
  const [search, setSearch] = useState('');
  const [deletingTx, setDeletingTx] = useState<TransactionRecord | null>(null);

  useEffect(() => {
    registerAmountTarget({
      id: 'income-inline-form',
      label: 'Income Amount',
      priority: 1,
      setAmount: (val) => setAmountStr(val),
    });
    return () => unregisterAmountTarget('income-inline-form');
  }, [registerAmountTarget, unregisterAmountTarget]);

  const incomeList = useMemo(
    () => transactions.filter((t) => t.type === 'income'),
    [transactions]
  );

  const weekRange = useMemo(() => getManilaWeekRange(todayIso), [todayIso]);
  const monthRange = useMemo(() => getManilaMonthRange(todayIso), [todayIso]);

  const filteredIncome = useMemo(() => {
    const q = search.trim().toLowerCase();
    return incomeList
      .filter((t) => {
        if (period === 'day' && t.date !== todayIso) return false;
        if (period === 'week' && !isDateInRange(t.date, weekRange)) return false;
        if (period === 'month' && !isDateInRange(t.date, monthRange)) return false;
        if (q) {
          const hay = `${t.description} ${t.category} ${t.notes}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [incomeList, period, todayIso, weekRange, monthRange, search]);

  const filteredTotalCentavos = useMemo(
    () => filteredIncome.reduce((s, t) => s + t.amountCentavos, 0),
    [filteredIncome]
  );

  const monthlyTotalCentavos = useMemo(
    () =>
      incomeList
        .filter((t) => isDateInRange(t.date, monthRange))
        .reduce((s, t) => s + t.amountCentavos, 0),
    [incomeList, monthRange]
  );

  const handleAddCategory = () => {
    const res = addCustomCategory(newCategory, 'income');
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
      setFormError('Please enter an income description.');
      return;
    }

    const centavos = parsePesoToCentavos(amountStr);
    if (centavos === null) {
      setFormError('Please enter a valid positive amount in ₱.');
      return;
    }

    if (!isValidISODate(date)) {
      setFormError('Please select a valid date received.');
      return;
    }

    if (!category.trim()) {
      setFormError('Please select an income category.');
      return;
    }

    addTransaction({
      type: 'income',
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
      {/* Top Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Income Received This Month
          </p>
          <p
            data-testid="income-monthly-total"
            className="mt-2 font-mono-num text-2xl font-bold text-emerald-700 dark:text-emerald-400"
          >
            {formatCentavos(monthlyTotalCentavos)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Filtered Income Total
          </p>
          <p
            data-testid="income-filtered-total"
            className="mt-2 font-mono-num text-2xl font-bold text-slate-900 dark:text-white"
          >
            {formatCentavos(filteredTotalCentavos)}
          </p>
        </div>
      </div>

      {/* Record Income Form */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
          Record Income
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Log salaries, allowances, freelance payouts, or bonuses — multiple entries per month supported.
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
                htmlFor="inc-desc"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Income Name / Description *
              </label>
              <input
                id="inc-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. Monthly Salary, Freelance"
                className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label
                htmlFor="inc-amount"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Amount (₱) *
              </label>
              <input
                id="inc-amount"
                type="text"
                inputMode="decimal"
                value={amountStr}
                onFocus={() => focusAmountTarget('income-inline-form')}
                onChange={(e) => setAmountStr(e.target.value)}
                placeholder="0.00"
                className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label
                htmlFor="inc-date"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Date Received *
              </label>
              <input
                id="inc-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="inc-category"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Income Category *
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
                    aria-label="New income category"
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
                  id="inc-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                >
                  {incomeCategories.map((c) => (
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
                htmlFor="inc-notes"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Notes (Optional)
              </label>
              <input
                id="inc-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Pay period, client name, or transfer reference"
                className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Add Income</span>
            </button>
          </div>
        </form>
      </section>

      {/* Income History */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            {(
              [
                { id: 'day', label: 'Today' },
                { id: 'week', label: 'This Week' },
                { id: 'month', label: 'This Month' },
                { id: 'all', label: 'All Time' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPeriod(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  period === tab.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search income..."
              aria-label="Search income history"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
          </div>
        </div>

        {filteredIncome.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No income entries found
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Use the form above to record your salary, allowance, or freelance income.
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
                {filteredIncome.map((tx) => (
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
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      {formatCentavos(tx.amountCentavos, { showSign: true })}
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
        title="Delete Income Entry"
        message={
          deletingTx
            ? `Remove "${deletingTx.description}" (${formatCentavos(
                deletingTx.amountCentavos
              )})? Your totals and remaining balance will update immediately.`
            : ''
        }
        onClose={() => setDeletingTx(null)}
        actions={[
          { label: 'Cancel', variant: 'secondary', onClick: () => setDeletingTx(null) },
          {
            label: 'Delete Income',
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
