import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Ban,
  CalendarClock,
  CheckCircle2,
  Clock,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import type { FutureExpenseDisplayStatus, FutureExpenseRecord } from '../types/finance';
import {
  filterAndSortFutureExpenses,
  getFutureExpenseDisplayStatus,
} from '../utils/futureExpenseLogic';
import {
  centavosToInputString,
  formatCentavos,
  parsePesoToCentavos,
} from '../utils/financeMath';
import { addDaysISO, formatDisplayDate, isValidISODate } from '../utils/manilaDate';
import { ConfirmModal } from './ConfirmModal';

interface FutureExpensesViewProps {
  initialEditingId?: string | null;
  onClearInitialEditing?: () => void;
}

export function FutureExpensesView({
  initialEditingId = null,
  onClearInitialEditing,
}: FutureExpensesViewProps) {
  const {
    futureExpenses,
    expenseCategories,
    todayIso,
    addFutureExpense,
    updateFutureExpense,
    markFutureExpenseAsPaid,
    markFutureExpenseAsUnpaid,
    cancelFutureExpense,
    reopenFutureExpense,
    deleteFutureExpense,
    addCustomCategory,
    registerAmountTarget,
    unregisterAmountTarget,
    focusAmountTarget,
  } = useFinance();

  // Add / Edit state
  const [editingRecord, setEditingRecord] = useState<FutureExpenseRecord | null>(null);
  const [description, setDescription] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [expectedDate, setExpectedDate] = useState(() => addDaysISO(todayIso, 3));
  const [category, setCategory] = useState(expenseCategories[0]?.name ?? 'Bills & Utilities');
  const [notes, setNotes] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [showNewCat, setShowNewCat] = useState(false);
  const [formError, setFormError] = useState('');

  // Filters
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | FutureExpenseDisplayStatus>('ALL');
  const [specificDate, setSpecificDate] = useState('');

  // Mark as Paid modal state
  const [payingRecord, setPayingRecord] = useState<FutureExpenseRecord | null>(null);
  const [payAmountStr, setPayAmountStr] = useState('');
  const [payDate, setPayDate] = useState(todayIso);
  const [payError, setPayError] = useState('');

  // Delete confirmation
  const [deletingRecord, setDeletingRecord] = useState<FutureExpenseRecord | null>(null);

  // Register inline Future Expense amount field for Floating Calculator
  useEffect(() => {
    registerAmountTarget({
      id: 'future-expense-form',
      label: editingRecord ? 'Future Expense Expected Amount' : 'Future Expense Amount',
      priority: 1,
      setAmount: (val) => setAmountStr(val),
    });
    return () => unregisterAmountTarget('future-expense-form');
  }, [registerAmountTarget, unregisterAmountTarget, editingRecord]);

  // Register Mark-as-Paid modal amount field at modal priority (priority 3) when open
  useEffect(() => {
    if (!payingRecord) return;
    registerAmountTarget({
      id: 'future-expense-pay-modal',
      label: 'Actual Amount Paid',
      priority: 3,
      setAmount: (val) => setPayAmountStr(val),
    });
    return () => unregisterAmountTarget('future-expense-pay-modal');
  }, [payingRecord, registerAmountTarget, unregisterAmountTarget]);

  // Handle opening directly into edit mode from Dashboard Upcoming Expenses
  useEffect(() => {
    if (!initialEditingId) return;
    const match = futureExpenses.find((f) => f.id === initialEditingId);
    if (match) {
      setEditingRecord(match);
      setDescription(match.description);
      setAmountStr(centavosToInputString(match.expectedAmountCentavos));
      setExpectedDate(match.expectedPaymentDate);
      setCategory(match.category);
      setNotes(match.notes);
      setFormError('');
    }
    onClearInitialEditing?.();
  }, [initialEditingId, futureExpenses, onClearInitialEditing]);

  const resetForm = () => {
    setEditingRecord(null);
    setDescription('');
    setAmountStr('');
    setExpectedDate(addDaysISO(todayIso, 3));
    setCategory(expenseCategories[0]?.name ?? 'Bills & Utilities');
    setNotes('');
    setFormError('');
    setShowNewCat(false);
    setNewCategory('');
  };

  const startEdit = (fe: FutureExpenseRecord) => {
    setEditingRecord(fe);
    setDescription(fe.description);
    setAmountStr(centavosToInputString(fe.expectedAmountCentavos));
    setExpectedDate(fe.expectedPaymentDate);
    setCategory(fe.category);
    setNotes(fe.notes);
    setFormError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openPayModal = (fe: FutureExpenseRecord) => {
    setPayingRecord(fe);
    setPayAmountStr(centavosToInputString(fe.expectedAmountCentavos));
    setPayDate(todayIso);
    setPayError('');
  };

  const handleConfirmPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingRecord) return;
    setPayError('');

    const centavos = parsePesoToCentavos(payAmountStr);
    if (centavos === null) {
      setPayError('Please enter a valid positive amount paid in ₱.');
      return;
    }
    if (!isValidISODate(payDate)) {
      setPayError('Please choose a valid payment date.');
      return;
    }

    markFutureExpenseAsPaid(payingRecord.id, {
      actualAmountCentavos: centavos,
      actualPaymentDate: payDate,
    });
    setPayingRecord(null);
  };

  const handleAddCategory = () => {
    const res = addCustomCategory(newCategory, 'expense');
    if (!res.ok) {
      setFormError(res.error ?? 'Invalid category.');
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
      setFormError('Please enter a valid positive expected amount in ₱.');
      return;
    }

    if (!isValidISODate(expectedDate)) {
      setFormError('Please choose a valid expected payment date.');
      return;
    }

    if (!category.trim()) {
      setFormError('Please select a category.');
      return;
    }

    if (editingRecord) {
      updateFutureExpense(editingRecord.id, {
        description: desc,
        expectedAmountCentavos: centavos,
        expectedPaymentDate: expectedDate,
        category,
        notes,
      });
    } else {
      addFutureExpense({
        description: desc,
        expectedAmountCentavos: centavos,
        expectedPaymentDate: expectedDate,
        category,
        notes,
      });
    }

    resetForm();
  };

  const summaryStats = useMemo(() => {
    let unpaidCentavos = 0;
    let unpaidCount = 0;
    let overdueOrTodayCount = 0;
    let paidCentavos = 0;
    let cancelledCount = 0;

    for (const fe of futureExpenses) {
      const disp = getFutureExpenseDisplayStatus(fe, todayIso);
      if (fe.status === 'Pending') {
        unpaidCentavos += fe.expectedAmountCentavos;
        unpaidCount += 1;
        if (disp === 'Overdue' || disp === 'Due Today') {
          overdueOrTodayCount += 1;
        }
      } else if (fe.status === 'Paid') {
        paidCentavos += fe.actualAmountCentavos ?? fe.expectedAmountCentavos;
      } else {
        cancelledCount += 1;
      }
    }

    return {
      unpaidCentavos,
      unpaidCount,
      overdueOrTodayCount,
      paidCentavos,
      cancelledCount,
    };
  }, [futureExpenses, todayIso]);

  const filteredList = useMemo(
    () =>
      filterAndSortFutureExpenses(futureExpenses, {
        search,
        categoryFilter,
        statusFilter,
        dateFilter: specificDate,
        todayIso,
      }),
    [futureExpenses, search, categoryFilter, statusFilter, specificDate, todayIso]
  );

  return (
    <div className="space-y-6">
      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Unpaid Commitments
          </p>
          <p
            data-testid="fe-unpaid-total"
            className="mt-2 font-mono-num text-2xl font-bold text-amber-600 dark:text-amber-400"
          >
            {formatCentavos(summaryStats.unpaidCentavos)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono-num">
            {summaryStats.unpaidCount} pending {summaryStats.unpaidCount === 1 ? 'bill' : 'bills'}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Due Today / Overdue
          </p>
          <p
            className={`mt-2 font-mono-num text-2xl font-bold ${
              summaryStats.overdueOrTodayCount > 0
                ? 'text-red-600 dark:text-red-400'
                : 'text-slate-900 dark:text-white'
            }`}
          >
            {summaryStats.overdueOrTodayCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Needs attention</p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Converted to Paid
          </p>
          <p className="mt-2 font-mono-num text-2xl font-bold text-emerald-700 dark:text-emerald-400">
            {formatCentavos(summaryStats.paidCentavos)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Moved to actual expenses
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Cancelled</p>
          <p className="mt-2 font-mono-num text-2xl font-bold text-slate-700 dark:text-slate-300">
            {summaryStats.cancelledCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Excluded from projections
          </p>
        </div>
      </div>

      {/* Add / Edit Future Expense Form */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {editingRecord ? 'Edit Future Expense' : 'Record Future Expense'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Plan upcoming bills and commitments without affecting your actual cash balance until paid.
            </p>
          </div>
          {editingRecord && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              Cancel Edit
            </button>
          )}
        </div>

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
                htmlFor="fe-desc"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Expense Name / Description *
              </label>
              <input
                id="fe-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. Electricity Bill, Internet Bill"
                className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label
                htmlFor="fe-amount"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Expected Amount (₱) *
              </label>
              <input
                id="fe-amount"
                type="text"
                inputMode="decimal"
                value={amountStr}
                onFocus={() => focusAmountTarget('future-expense-form')}
                onChange={(e) => setAmountStr(e.target.value)}
                placeholder="0.00"
                className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label
                htmlFor="fe-date"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Expected Payment Date *
              </label>
              <input
                id="fe-date"
                type="date"
                value={expectedDate}
                onChange={(e) => setExpectedDate(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="fe-category"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Expense Category *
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
                    aria-label="New future expense category"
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
                  id="fe-category"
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
                htmlFor="fe-notes"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Notes (Optional)
              </label>
              <input
                id="fe-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Billing account, due details, or reminder"
                className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>{editingRecord ? 'Save Changes' : 'Add Future Expense'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Filter & List */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search future expenses..."
              aria-label="Search future expenses"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'ALL' | FutureExpenseDisplayStatus)
            }
            aria-label="Filter future expenses by status"
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
          >
            <option value="ALL">All Statuses</option>
            <option value="Upcoming">Upcoming</option>
            <option value="Due Today">Due Today</option>
            <option value="Overdue">Overdue</option>
            <option value="Paid">Paid</option>
            <option value="Cancelled">Cancelled</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter future expenses by category"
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
              aria-label="Filter future expenses by expected date"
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
        </div>

        {filteredList.length === 0 ? (
          <div className="py-12 text-center">
            <CalendarClock className="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No future expenses recorded
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Add upcoming bills like Electricity, Internet, Loans, or Shopee COD orders above.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto mt-2">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 pr-4">Expected Date</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 pl-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {filteredList.map((fe) => {
                  const displayStatus = getFutureExpenseDisplayStatus(fe, todayIso);
                  const StatusIcon =
                    displayStatus === 'Overdue'
                      ? AlertCircle
                      : displayStatus === 'Paid'
                      ? CheckCircle2
                      : displayStatus === 'Cancelled'
                      ? Ban
                      : Clock;

                  const statusClass =
                    displayStatus === 'Overdue'
                      ? 'text-red-600 dark:text-red-400 font-semibold'
                      : displayStatus === 'Due Today'
                      ? 'text-amber-600 dark:text-amber-400 font-semibold'
                      : displayStatus === 'Paid'
                      ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                      : displayStatus === 'Cancelled'
                      ? 'text-slate-400 dark:text-slate-500'
                      : 'text-teal-700 dark:text-teal-400';

                  return (
                    <tr
                      key={fe.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 pr-4 font-mono-num text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {formatDisplayDate(fe.expectedPaymentDate)}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900 dark:text-white">
                          {fe.description}
                          {fe.linkedDeliveryId && (
                            <span className="ml-2 text-xs font-normal text-orange-600 dark:text-orange-400">
                              · Shopee Order
                            </span>
                          )}
                        </p>
                        {fe.notes && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            {fe.notes}
                          </p>
                        )}
                        {fe.status === 'Paid' && fe.actualPaymentDate && (
                          <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-0.5 font-mono-num">
                            Paid on {formatDisplayDate(fe.actualPaymentDate)}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1.5 text-xs ${statusClass}`}>
                          <StatusIcon className="w-3.5 h-3.5 shrink-0" />
                          <span>{displayStatus}</span>
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {fe.category}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-semibold whitespace-nowrap">
                        {fe.status === 'Paid' &&
                        fe.actualAmountCentavos &&
                        fe.actualAmountCentavos !== fe.expectedAmountCentavos ? (
                          <div>
                            <span className="text-emerald-700 dark:text-emerald-400">
                              {formatCentavos(fe.actualAmountCentavos)}
                            </span>
                            <span className="block text-[11px] font-normal text-slate-400 line-through">
                              {formatCentavos(fe.expectedAmountCentavos)}
                            </span>
                          </div>
                        ) : (
                          <span
                            className={
                              fe.status === 'Cancelled'
                                ? 'text-slate-400 line-through'
                                : fe.status === 'Paid'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }
                          >
                            {formatCentavos(fe.expectedAmountCentavos)}
                          </span>
                        )}
                      </td>
                      <td className="py-3 pl-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {fe.status === 'Pending' && (
                            <>
                              <button
                                type="button"
                                onClick={() => openPayModal(fe)}
                                className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium"
                              >
                                Mark Paid
                              </button>
                              <button
                                type="button"
                                onClick={() => cancelFutureExpense(fe.id)}
                                aria-label={`Cancel '${fe.description}'`}
                                title="Cancel upcoming expense"
                                className="p-1.5 rounded-md text-slate-500 hover:text-amber-600 hover:bg-amber-50 dark:text-slate-400 dark:hover:text-amber-400 dark:hover:bg-amber-950/40"
                              >
                                <Ban className="w-4 h-4" />
                              </button>
                            </>
                          )}
                          {fe.status === 'Paid' && (
                            <button
                              type="button"
                              onClick={() => markFutureExpenseAsUnpaid(fe.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Mark Unpaid</span>
                            </button>
                          )}
                          {fe.status === 'Cancelled' && (
                            <button
                              type="button"
                              onClick={() => reopenFutureExpense(fe.id)}
                              className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                            >
                              Restore
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => startEdit(fe)}
                            aria-label={`Edit '${fe.description}'`}
                            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingRecord(fe)}
                            aria-label={`Delete '${fe.description}'`}
                            className="p-1.5 rounded-md text-slate-500 hover:text-red-600 hover:bg-red-50 dark:text-slate-400 dark:hover:text-red-400 dark:hover:bg-red-950/50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Mark as Paid Modal (supports custom actual amount & payment date) */}
      {payingRecord && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mark-paid-title"
        >
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
            <div className="flex items-center justify-between gap-4 pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2
                id="mark-paid-title"
                className="font-display text-lg font-semibold text-slate-900 dark:text-white"
              >
                Mark as Paid
              </h2>
              <button
                type="button"
                onClick={() => setPayingRecord(null)}
                aria-label="Close payment dialog"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmPayment} className="mt-4 space-y-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Converting <strong className="text-slate-800 dark:text-slate-200">{payingRecord.description}</strong>{' '}
                into an actual expense transaction. Adjust the amount if your actual bill differed
                from {formatCentavos(payingRecord.expectedAmountCentavos)}.
              </p>

              {payError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
                >
                  {payError}
                </div>
              )}

              <div>
                <label
                  htmlFor="pay-actual-amount"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Actual Amount Paid (₱) *
                </label>
                <input
                  id="pay-actual-amount"
                  type="text"
                  inputMode="decimal"
                  value={payAmountStr}
                  onFocus={() => focusAmountTarget('future-expense-pay-modal')}
                  onChange={(e) => setPayAmountStr(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label
                  htmlFor="pay-actual-date"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Actual Payment Date *
                </label>
                <input
                  id="pay-actual-date"
                  type="date"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num text-slate-900 dark:text-white"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setPayingRecord(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium"
                >
                  Confirm Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      <ConfirmModal
        isOpen={deletingRecord !== null}
        title="Delete Future Expense"
        message={
          deletingRecord?.linkedExpenseId
            ? `"${deletingRecord.description}" was already paid and converted to an actual expense. Would you like to delete its actual expense record too?`
            : deletingRecord
            ? `Remove "${deletingRecord.description}" (${formatCentavos(
                deletingRecord.expectedAmountCentavos
              )}) from Future Expenses?`
            : ''
        }
        onClose={() => setDeletingRecord(null)}
        actions={
          deletingRecord?.linkedExpenseId
            ? [
                {
                  label: 'Cancel',
                  variant: 'secondary',
                  onClick: () => setDeletingRecord(null),
                },
                {
                  label: 'Keep Actual Expense',
                  variant: 'secondary',
                  onClick: () => {
                    deleteFutureExpense(deletingRecord.id, false);
                    setDeletingRecord(null);
                  },
                },
                {
                  label: 'Delete Both',
                  variant: 'danger',
                  onClick: () => {
                    deleteFutureExpense(deletingRecord.id, true);
                    setDeletingRecord(null);
                  },
                },
              ]
            : [
                {
                  label: 'Cancel',
                  variant: 'secondary',
                  onClick: () => setDeletingRecord(null),
                },
                {
                  label: 'Delete',
                  variant: 'danger',
                  onClick: () => {
                    if (deletingRecord) deleteFutureExpense(deletingRecord.id, false);
                    setDeletingRecord(null);
                  },
                },
              ]
        }
      />
    </div>
  );
}
