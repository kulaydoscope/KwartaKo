import React, { useMemo, useState } from 'react';
import { Pencil, Search, Trash2 } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import type { TransactionRecord, TransactionType } from '../types/finance';
import { formatCentavos } from '../utils/financeMath';
import { formatDisplayDate } from '../utils/manilaDate';
import { ConfirmModal } from './ConfirmModal';

interface TransactionsViewProps {
  onEditTransaction: (tx: TransactionRecord) => void;
}

export function TransactionsView({ onEditTransaction }: TransactionsViewProps) {
  const { transactions, categories, deleteTransaction } = useFinance();

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | TransactionType>('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [deletingTx, setDeletingTx] = useState<TransactionRecord | null>(null);

  const uniqueCategoryNames = useMemo(() => {
    const names = new Set<string>(categories.map((c) => c.name));
    transactions.forEach((t) => names.add(t.category));
    return Array.from(names).sort();
  }, [categories, transactions]);

  const filteredTransactions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions
      .filter((tx) => {
        if (typeFilter !== 'ALL' && tx.type !== typeFilter) return false;
        if (categoryFilter !== 'ALL' && tx.category !== categoryFilter) return false;
        if (startDate && tx.date < startDate) return false;
        if (endDate && tx.date > endDate) return false;
        if (q) {
          const hay = `${tx.description} ${tx.category} ${tx.notes}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [transactions, typeFilter, categoryFilter, startDate, endDate, search]);

  const totals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const t of filteredTransactions) {
      if (t.type === 'income') income += t.amountCentavos;
      else expense += t.amountCentavos;
    }
    return { income, expense, net: income - expense };
  }, [filteredTransactions]);

  const clearFilters = () => {
    setSearch('');
    setTypeFilter('ALL');
    setCategoryFilter('ALL');
    setStartDate('');
    setEndDate('');
  };

  return (
    <div className="space-y-6">
      {/* Ledger Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Filtered Income
          </p>
          <p className="mt-1.5 font-mono-num text-xl font-bold text-emerald-700 dark:text-emerald-400">
            {formatCentavos(totals.income)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Filtered Expenses
          </p>
          <p className="mt-1.5 font-mono-num text-xl font-bold text-rose-700 dark:text-rose-400">
            {formatCentavos(totals.expense)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Net Balance
          </p>
          <p
            className={`mt-1.5 font-mono-num text-xl font-bold ${
              totals.net < 0
                ? 'text-rose-700 dark:text-rose-400'
                : 'text-slate-900 dark:text-white'
            }`}
          >
            {formatCentavos(totals.net)}
          </p>
        </div>
      </div>

      {/* Filters & Chronological Ledger */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search transactions..."
              aria-label="Search transactions"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'ALL' | TransactionType)}
            aria-label="Filter by transaction type"
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
          >
            <option value="ALL">All Types</option>
            <option value="income">Income Only</option>
            <option value="expense">Expenses Only</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
          >
            <option value="ALL">All Categories</option>
            {uniqueCategoryNames.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2">
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              aria-label="Start date filter"
              className="w-full min-w-0 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono-num text-slate-900 dark:text-white"
            />
            <span className="text-xs text-slate-400">–</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              aria-label="End date filter"
              className="w-full min-w-0 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono-num text-slate-900 dark:text-white"
            />
          </div>
        </div>

        {(search || typeFilter !== 'ALL' || categoryFilter !== 'ALL' || startDate || endDate) && (
          <div className="pt-3 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{filteredTransactions.length} matching records</span>
            <button
              type="button"
              onClick={clearFilters}
              className="font-medium text-teal-700 dark:text-teal-400 hover:underline"
            >
              Reset filters
            </button>
          </div>
        )}

        {filteredTransactions.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No transactions to display
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Use Quick Add in the top bar to record your first income or expense.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto mt-2">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 pr-4">Date</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 pl-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {filteredTransactions.map((tx) => (
                  <tr
                    key={tx.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 pr-4 font-mono-num text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {formatDisplayDate(tx.date)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`text-xs font-semibold ${
                          tx.type === 'income'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {tx.type === 'income' ? 'Income' : 'Expense'}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900 dark:text-white">
                        {tx.description}
                        {tx.linkedDeliveryId && (
                          <span className="ml-2 text-xs font-normal text-orange-600 dark:text-orange-400">
                            · Shopee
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
                    <td
                      className={`py-3 px-4 text-right font-mono-num font-semibold whitespace-nowrap ${
                        tx.type === 'income'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {formatCentavos(
                        tx.type === 'income' ? tx.amountCentavos : -tx.amountCentavos,
                        { showSign: true }
                      )}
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
        title="Delete Transaction"
        message={
          deletingTx
            ? `Delete "${deletingTx.description}" (${formatCentavos(
                deletingTx.amountCentavos
              )})?`
            : ''
        }
        onClose={() => setDeletingTx(null)}
        actions={[
          { label: 'Cancel', variant: 'secondary', onClick: () => setDeletingTx(null) },
          {
            label: 'Delete',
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
