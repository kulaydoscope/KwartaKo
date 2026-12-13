import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import type { TransactionRecord, TransactionType } from '../types/finance';
import { centavosToInputString, parsePesoToCentavos } from '../utils/financeMath';
import { isValidISODate } from '../utils/manilaDate';

interface QuickAddModalProps {
  isOpen: boolean;
  initialType?: TransactionType;
  editingTransaction?: TransactionRecord | null;
  onClose: () => void;
}

export function QuickAddModal({
  isOpen,
  initialType = 'expense',
  editingTransaction = null,
  onClose,
}: QuickAddModalProps) {
  const {
    todayIso,
    expenseCategories,
    incomeCategories,
    addTransaction,
    updateTransaction,
    addCustomCategory,
    registerAmountTarget,
    unregisterAmountTarget,
    focusAmountTarget,
  } = useFinance();

  const [type, setType] = useState<TransactionType>(initialType);
  const [description, setDescription] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [date, setDate] = useState(todayIso);
  const [category, setCategory] = useState('');
  const [notes, setNotes] = useState('');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [showNewCategoryInput, setShowNewCategoryInput] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    registerAmountTarget({
      id: 'quick-add-modal',
      label: type === 'income' ? 'Quick Add Income Amount' : 'Quick Add Expense Amount',
      priority: 2,
      setAmount: (val) => setAmountStr(val),
    });
    return () => unregisterAmountTarget('quick-add-modal');
  }, [isOpen, type, registerAmountTarget, unregisterAmountTarget]);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setShowNewCategoryInput(false);
    setNewCategoryName('');

    if (editingTransaction) {
      setType(editingTransaction.type);
      setDescription(editingTransaction.description);
      setAmountStr(centavosToInputString(editingTransaction.amountCentavos));
      setDate(editingTransaction.date);
      setCategory(editingTransaction.category);
      setNotes(editingTransaction.notes);
    } else {
      setType(initialType);
      setDescription('');
      setAmountStr('');
      setDate(todayIso);
      const list = initialType === 'income' ? incomeCategories : expenseCategories;
      setCategory(list[0]?.name ?? '');
      setNotes('');
    }
  }, [isOpen, initialType, editingTransaction, todayIso, expenseCategories, incomeCategories]);

  if (!isOpen) return null;

  const activeCategories = type === 'income' ? incomeCategories : expenseCategories;

  const handleTypeSwitch = (nextType: TransactionType) => {
    if (editingTransaction) return;
    setType(nextType);
    const list = nextType === 'income' ? incomeCategories : expenseCategories;
    setCategory(list[0]?.name ?? '');
    setShowNewCategoryInput(false);
    setError('');
  };

  const handleAddCustomCategory = () => {
    const res = addCustomCategory(newCategoryName, type);
    if (!res.ok) {
      setError(res.error ?? 'Could not add category.');
      return;
    }
    setCategory(newCategoryName.trim());
    setNewCategoryName('');
    setShowNewCategoryInput(false);
    setError('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const trimmedDesc = description.trim();
    if (!trimmedDesc) {
      setError(
        type === 'income'
          ? 'Please enter an income description.'
          : 'Please enter an expense description.'
      );
      return;
    }

    const centavos = parsePesoToCentavos(amountStr);
    if (centavos === null) {
      setError('Please enter a valid positive amount in ₱ (up to 2 decimal places).');
      return;
    }

    if (!isValidISODate(date)) {
      setError('Please choose a valid calendar date.');
      return;
    }

    if (!category.trim()) {
      setError('Please select a category.');
      return;
    }

    if (editingTransaction) {
      updateTransaction(editingTransaction.id, {
        description: trimmedDesc,
        amountCentavos: centavos,
        date,
        category,
        notes,
      });
    } else {
      addTransaction({
        type,
        description: trimmedDesc,
        amountCentavos: centavos,
        date,
        category,
        notes,
      });
    }

    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-add-title"
    >
      <div className="w-full max-w-lg rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <h2
            id="quick-add-title"
            className="font-display text-lg font-semibold text-slate-900 dark:text-white"
          >
            {editingTransaction
              ? `Edit ${editingTransaction.type === 'income' ? 'Income' : 'Expense'}`
              : 'Quick Add Transaction'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close transaction form"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!editingTransaction && (
          <div className="mt-4 grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => handleTypeSwitch('expense')}
              className={`py-2 text-sm font-medium rounded-md transition-colors ${
                type === 'expense'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Expense
            </button>
            <button
              type="button"
              onClick={() => handleTypeSwitch('income')}
              className={`py-2 text-sm font-medium rounded-md transition-colors ${
                type === 'income'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Income
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {error && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="qa-description"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              {type === 'income' ? 'Income Name / Description' : 'Expense Name / Short Description'} *
            </label>
            <input
              id="qa-description"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                type === 'income'
                  ? 'e.g. Monthly Salary, Freelance Project'
                  : 'e.g. Lunch, Coffee, Gasoline, Shopee Purchase'
              }
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600"
              autoFocus
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="qa-amount"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Amount (₱) *
              </label>
              <input
                id="qa-amount"
                type="text"
                inputMode="decimal"
                value={amountStr}
                onFocus={() => focusAmountTarget('quick-add-modal')}
                onChange={(e) => setAmountStr(e.target.value)}
                placeholder="0.00"
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div>
              <label
                htmlFor="qa-date"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                {type === 'income' ? 'Date Received' : 'Date of Expense'} *
              </label>
              <input
                id="qa-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="qa-category"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Category *
              </label>
              <button
                type="button"
                onClick={() => setShowNewCategoryInput((v) => !v)}
                className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline"
              >
                {showNewCategoryInput ? 'Cancel new category' : '+ Custom category'}
              </button>
            </div>

            {showNewCategoryInput ? (
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="New category name"
                  aria-label="New category name"
                  className="flex-1 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
                <button
                  type="button"
                  onClick={handleAddCustomCategory}
                  className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-slate-700 text-white text-xs font-medium hover:bg-slate-800 whitespace-nowrap"
                >
                  Add
                </button>
              </div>
            ) : (
              <select
                id="qa-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                {activeCategories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label
              htmlFor="qa-notes"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Notes (Optional)
            </label>
            <textarea
              id="qa-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional details or reference"
              className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-medium transition-colors"
            >
              {editingTransaction
                ? 'Save Changes'
                : type === 'income'
                ? 'Save Income'
                : 'Save Expense'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
