import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Calendar,
  CalendarClock,
  Clock,
  Package,
  Plus,
  Truck,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import type { DateFilterPreset, NavSection } from '../types/finance';
import {
  calculateFinancialSummary,
  evaluateBudgetStatus,
  formatCentavos,
} from '../utils/financeMath';
import {
  filterAndSortFutureExpenses,
  getFutureExpenseDisplayStatus,
  getFutureExpenseUrgency,
} from '../utils/futureExpenseLogic';
import {
  filterAndSortDeliveries,
  getDeliveryArrivalIndicator,
  isDeliveryOverdue,
} from '../utils/deliveryLogic';
import {
  formatDisplayDate,
  getManilaMonthRange,
  resolveDateRange,
} from '../utils/manilaDate';
import { CategoryDistributionChart, IncomeVsExpenseChart } from './FinanceCharts';

interface DashboardViewProps {
  onNavigate: (section: NavSection) => void;
  onOpenQuickAdd: (type?: 'expense' | 'income') => void;
  onEditFutureExpense?: (futureExpenseId: string) => void;
}

const DATE_PRESETS: Array<{ id: DateFilterPreset; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'This Week' },
  { id: 'month', label: 'This Month' },
  { id: 'prev_month', label: 'Previous Month' },
  { id: 'custom', label: 'Custom Range' },
];

export function DashboardView({
  onNavigate,
  onOpenQuickAdd,
  onEditFutureExpense,
}: DashboardViewProps) {
  const { transactions, deliveries, futureExpenses, preferences, todayIso } = useFinance();

  const [preset, setPreset] = useState<DateFilterPreset>('month');
  const [customStart, setCustomStart] = useState(() => getManilaMonthRange(todayIso).start);
  const [customEnd, setCustomEnd] = useState(() => todayIso);

  const activeRange = useMemo(
    () =>
      resolveDateRange(preset, todayIso, {
        start: customStart,
        end: customEnd,
      }),
    [preset, todayIso, customStart, customEnd]
  );

  const summary = useMemo(
    () => calculateFinancialSummary(transactions, activeRange, todayIso, futureExpenses),
    [transactions, activeRange, todayIso, futureExpenses]
  );

  const budgetStatus = useMemo(
    () => evaluateBudgetStatus(preferences.monthlyBudgetCentavos, summary.monthlyExpenseCentavos),
    [preferences.monthlyBudgetCentavos, summary.monthlyExpenseCentavos]
  );

  const upcomingDeliveries = useMemo(
    () =>
      filterAndSortDeliveries(deliveries, {
        statusFilter: 'ACTIVE',
        todayIso,
        sortOrder: 'expected_asc',
      }),
    [deliveries, todayIso]
  );

  const pendingFutureExpenses = useMemo(
    () =>
      filterAndSortFutureExpenses(futureExpenses, { todayIso }).filter(
        (f) => f.status === 'Pending'
      ),
    [futureExpenses, todayIso]
  );

  const totalAllUnpaidFutureCentavos = useMemo(
    () => pendingFutureExpenses.reduce((acc, f) => acc + f.expectedAmountCentavos, 0),
    [pendingFutureExpenses]
  );

  const recentInRange = useMemo(
    () =>
      transactions
        .filter((t) => t.date >= activeRange.start && t.date <= activeRange.end)
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
        .slice(0, 6),
    [transactions, activeRange]
  );

  const delayedCount = upcomingDeliveries.filter((d) => isDeliveryOverdue(d, todayIso)).length;

  return (
    <div className="space-y-6">
      {/* Filter Toolbar */}
      <section
        aria-label="Date range filter"
        className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4"
      >
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
          {DATE_PRESETS.map((p) => {
            const active = preset === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setPreset(p.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          {preset === 'custom' ? (
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="dash-start" className="text-slate-500 dark:text-slate-400">
                From
              </label>
              <input
                id="dash-start"
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono-num text-xs text-slate-900 dark:text-white"
              />
              <label htmlFor="dash-end" className="text-slate-500 dark:text-slate-400">
                To
              </label>
              <input
                id="dash-end"
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono-num text-xs text-slate-900 dark:text-white"
              />
            </div>
          ) : (
            <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
              <Calendar className="w-3.5 h-3.5 shrink-0" />
              <span className="font-mono-num">
                {formatDisplayDate(activeRange.start)} – {formatDisplayDate(activeRange.end)}
              </span>
            </div>
          )}
        </div>
      </section>

      {/* Budget Alert Banner if Approaching or Exceeded */}
      {budgetStatus && budgetStatus.level !== 'healthy' && (
        <div
          role="status"
          className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border p-4 ${
            budgetStatus.level === 'exceeded'
              ? 'bg-red-50 border-red-200 text-red-900 dark:bg-red-950/40 dark:border-red-900 dark:text-red-200'
              : 'bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-950/40 dark:border-amber-900 dark:text-amber-200'
          }`}
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
            <div className="text-sm">
              <p className="font-semibold">
                {budgetStatus.level === 'exceeded'
                  ? 'Monthly budget exceeded'
                  : 'Approaching monthly budget limit'}
              </p>
              <p className="text-xs opacity-90 mt-0.5 font-mono-num">
                Actual spend {formatCentavos(budgetStatus.spentCentavos)} of{' '}
                {formatCentavos(budgetStatus.budgetCentavos)} ({budgetStatus.percentConsumed}%)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="text-xs font-semibold underline underline-offset-2 self-start sm:self-center whitespace-nowrap"
          >
            Review Budget
          </button>
        </div>
      )}

      {/* Primary Financial Overview Cards (Actual vs Unpaid Future vs Projected) */}
      <section aria-label="Financial Overview" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Income</p>
          <p
            data-testid="kpi-total-income"
            className="mt-2 font-mono-num text-2xl font-bold text-emerald-700 dark:text-emerald-400"
          >
            {formatCentavos(summary.totalIncomeCentavos)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono-num">
            {summary.incomeCount} {summary.incomeCount === 1 ? 'entry' : 'entries'}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Actual Expenses</p>
          <p
            data-testid="kpi-total-expenses"
            className="mt-2 font-mono-num text-2xl font-bold text-rose-700 dark:text-rose-400"
          >
            {formatCentavos(summary.totalExpenseCentavos)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono-num">
            {summary.expenseCount} paid {summary.expenseCount === 1 ? 'entry' : 'entries'}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Actual Remaining Balance
          </p>
          <p
            data-testid="kpi-remaining-balance"
            className={`mt-2 font-mono-num text-2xl font-bold ${
              summary.remainingBalanceCentavos < 0
                ? 'text-rose-700 dark:text-rose-400'
                : 'text-slate-900 dark:text-white'
            }`}
          >
            {formatCentavos(summary.remainingBalanceCentavos)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            Income minus actual expenses
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Unpaid Future Expenses
            </p>
            <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
              Planned
            </span>
          </div>
          <p
            data-testid="kpi-unpaid-future"
            className="mt-2 font-mono-num text-2xl font-bold text-amber-600 dark:text-amber-400"
          >
            {formatCentavos(summary.unpaidFutureExpenseCentavos)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono-num">
            {summary.unpaidFutureExpenseCount}{' '}
            {summary.unpaidFutureExpenseCount === 1 ? 'commitment' : 'commitments'} in period
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:col-span-2 xl:col-span-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Projected Remaining Balance
            </p>
            <span className="text-[11px] font-medium text-teal-700 dark:text-teal-400">
              Projected
            </span>
          </div>
          <p
            data-testid="kpi-projected-balance"
            className={`mt-2 font-mono-num text-2xl font-bold ${
              summary.projectedRemainingBalanceCentavos < 0
                ? 'text-rose-700 dark:text-rose-400'
                : 'text-teal-700 dark:text-teal-400'
            }`}
          >
            {formatCentavos(summary.projectedRemainingBalanceCentavos)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            After unpaid future expenses
          </p>
        </div>
      </section>

      {/* Spending Cadence & Savings Strip */}
      <section
        aria-label="Spending cadence and savings overview"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Daily Actual Expenses
            </p>
            <p
              data-testid="cadence-daily"
              className="mt-1.5 font-mono-num text-xl font-semibold text-slate-900 dark:text-white"
            >
              {formatCentavos(summary.dailyExpenseCentavos)}
            </p>
          </div>
          <span className="text-xs font-mono-num text-slate-400 dark:text-slate-500">
            {formatDisplayDate(todayIso)}
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Weekly Actual Expenses
            </p>
            <p
              data-testid="cadence-weekly"
              className="mt-1.5 font-mono-num text-xl font-semibold text-slate-900 dark:text-white"
            >
              {formatCentavos(summary.weeklyExpenseCentavos)}
            </p>
          </div>
          <span className="text-xs text-slate-400 dark:text-slate-500">Current week</span>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Monthly Actual Expenses
            </p>
            <p
              data-testid="cadence-monthly"
              className="mt-1.5 font-mono-num text-xl font-semibold text-slate-900 dark:text-white"
            >
              {formatCentavos(summary.monthlyExpenseCentavos)}
            </p>
          </div>
          <span className="text-xs text-slate-400 dark:text-slate-500">Current month</span>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Total Savings · Transactions
            </p>
            <p
              data-testid="kpi-total-savings"
              className="mt-1.5 font-mono-num text-xl font-semibold text-teal-700 dark:text-teal-400"
            >
              {formatCentavos(summary.netSavingsCentavos)}
            </p>
          </div>
          <div className="text-right text-xs text-slate-500 dark:text-slate-400 font-mono-num">
            <p data-testid="kpi-transaction-count">{summary.transactionCount} tx</p>
            <p>
              {summary.savingsRatePercent !== null ? `${summary.savingsRatePercent}%` : '—'}
            </p>
          </div>
        </div>
      </section>

      {/* Dedicated Upcoming Expenses Section */}
      <section
        aria-label="Upcoming Expenses"
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Upcoming Expenses
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
              Total Unpaid:{' '}
              <strong className="text-amber-600 dark:text-amber-400">
                {formatCentavos(totalAllUnpaidFutureCentavos)}
              </strong>{' '}
              ({pendingFutureExpenses.length})
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('future-expenses')}
            className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap self-start sm:self-center"
          >
            <span>Manage future expenses</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {pendingFutureExpenses.length === 0 ? (
          <div className="py-8 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <CalendarClock className="w-7 h-7 text-slate-300 dark:text-slate-600 shrink-0" />
              <div>
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  No upcoming unpaid commitments
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Record upcoming bills, subscriptions, or Shopee COD orders to track projected balance.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('future-expenses')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Future Expense</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {pendingFutureExpenses.slice(0, 6).map((fe) => {
              const displayStatus = getFutureExpenseDisplayStatus(fe, todayIso);
              const urgency = getFutureExpenseUrgency(fe, todayIso);
              const UrgencyIcon = displayStatus === 'Overdue' ? AlertCircle : Clock;
              const urgencyClass =
                displayStatus === 'Overdue'
                  ? 'text-red-600 dark:text-red-400 font-semibold'
                  : displayStatus === 'Due Today' || urgency === 'Due This Week'
                  ? 'text-amber-600 dark:text-amber-400 font-semibold'
                  : 'text-teal-700 dark:text-teal-400';

              return (
                <button
                  key={fe.id}
                  type="button"
                  onClick={() =>
                    onEditFutureExpense
                      ? onEditFutureExpense(fe.id)
                      : onNavigate('future-expenses')
                  }
                  className="w-full py-3 flex items-center justify-between gap-4 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 rounded-lg px-2 -mx-2 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {fe.description}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-1.5">
                      <span className="font-mono-num">
                        Due {formatDisplayDate(fe.expectedPaymentDate)}
                      </span>
                      {urgency !== displayStatus && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{displayStatus}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className={`inline-flex items-center gap-1 ${urgencyClass}`}>
                        <UrgencyIcon className="w-3 h-3 shrink-0" />
                        <span>{urgency}</span>
                      </span>
                    </p>
                  </div>
                  <span className="font-mono-num text-sm font-semibold text-amber-600 dark:text-amber-400 shrink-0">
                    {formatCentavos(fe.expectedAmountCentavos)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Charts Row */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Income vs Actual Expenses
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Cash flow across selected date range
              </p>
            </div>
          </div>
          <IncomeVsExpenseChart
            series={summary.dailySeries}
            totalIncomeCentavos={summary.totalIncomeCentavos}
            totalExpenseCentavos={summary.totalExpenseCentavos}
          />
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Actual Expense Distribution by Category
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Where your money is going
              </p>
            </div>
          </div>
          <CategoryDistributionChart
            breakdown={summary.categoryBreakdown}
            totalExpenseCentavos={summary.totalExpenseCentavos}
          />
        </div>
      </section>

      {/* Bottom Row: Recent Activity + Upcoming Shopee Deliveries */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Transactions */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Recent Activity
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('transactions')}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
            >
              <span>View all</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {recentInRange.length === 0 ? (
            <div className="py-10 flex flex-col items-center justify-center text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No transactions in this period
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-xs">
                Start by logging your income or recording today&apos;s expenses.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenQuickAdd('income')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Income</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenQuickAdd('expense')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 text-white text-xs font-medium"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Expense</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {recentInRange.map((tx) => (
                <div
                  key={tx.id}
                  className="py-3 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {tx.description}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      <span>{tx.category}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono-num">{formatDisplayDate(tx.date)}</span>
                      {tx.linkedDeliveryId && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className="text-orange-600 dark:text-orange-400">Shopee</span>
                        </>
                      )}
                    </p>
                  </div>
                  <span
                    className={`font-mono-num text-sm font-semibold shrink-0 ${
                      tx.type === 'income'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {formatCentavos(tx.type === 'income' ? tx.amountCentavos : -tx.amountCentavos, {
                      showSign: true,
                    })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Upcoming Shopee Deliveries */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Shopee Deliveries
              </h2>
              {delayedCount > 0 && (
                <span className="text-xs font-medium text-red-600 dark:text-red-400">
                  · {delayedCount} delayed
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => onNavigate('deliveries')}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
            >
              <span>Manage orders</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {upcomingDeliveries.length === 0 ? (
            <div className="py-10 flex flex-col items-center justify-center text-center">
              <Package className="w-8 h-8 text-slate-300 dark:text-slate-600 mb-2" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No incoming Shopee orders
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-xs">
                Track upcoming Shopee parcels, expected arrival dates, and link orders to your expenses.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('deliveries')}
                className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Truck className="w-3.5 h-3.5" />
                <span>Track Shopee Order</span>
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {upcomingDeliveries.slice(0, 5).map((del) => {
                const indicator = getDeliveryArrivalIndicator(del, todayIso);
                const indicatorColor =
                  indicator === 'Delayed'
                    ? 'text-red-600 dark:text-red-400'
                    : indicator === 'Arriving Today'
                    ? 'text-teal-700 dark:text-teal-400 font-semibold'
                    : indicator === 'Arriving Tomorrow' || indicator === 'Arriving Soon'
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-slate-500 dark:text-slate-400';

                return (
                  <div
                    key={del.id}
                    className="py-3 flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {del.itemName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        <span>{del.status}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono-num">
                          ETA {formatDisplayDate(del.expectedDeliveryDate)}
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span className={indicatorColor}>{indicator}</span>
                      </p>
                    </div>
                    <span className="font-mono-num text-sm font-semibold text-slate-900 dark:text-white shrink-0">
                      {formatCentavos(del.amountCentavos)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
