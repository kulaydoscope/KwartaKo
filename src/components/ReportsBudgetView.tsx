import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import {
  calculateMonthlyReport,
  centavosToInputString,
  evaluateBudgetStatus,
  formatCentavos,
  parsePesoToCentavos,
} from '../utils/financeMath';
import { formatDisplayDate, formatMonthYear } from '../utils/manilaDate';

export function ReportsBudgetView() {
  const { transactions, futureExpenses, preferences, todayIso, setMonthlyBudget } = useFinance();

  const [selectedMonth, setSelectedMonth] = useState(() => todayIso.slice(0, 7));
  const [budgetInput, setBudgetInput] = useState(() =>
    preferences.monthlyBudgetCentavos
      ? centavosToInputString(preferences.monthlyBudgetCentavos)
      : ''
  );
  const [budgetError, setBudgetError] = useState('');
  const [budgetSavedMsg, setBudgetSavedMsg] = useState('');

  const monthReferenceIso = `${selectedMonth}-01`;

  const report = useMemo(
    () => calculateMonthlyReport(transactions, monthReferenceIso, futureExpenses, todayIso),
    [transactions, monthReferenceIso, futureExpenses, todayIso]
  );

  const budgetStatus = useMemo(
    () =>
      evaluateBudgetStatus(
        preferences.monthlyBudgetCentavos,
        report.totalExpenseCentavos
      ),
    [preferences.monthlyBudgetCentavos, report.totalExpenseCentavos]
  );

  const activeSpendingDays = useMemo(
    () => report.dailyBreakdown.filter((d) => d.expenseCentavos > 0),
    [report.dailyBreakdown]
  );

  const maxDailyCentavos = useMemo(
    () => Math.max(100, ...report.dailyBreakdown.map((d) => d.expenseCentavos)),
    [report.dailyBreakdown]
  );

  const handleSaveBudget = (e: React.FormEvent) => {
    e.preventDefault();
    setBudgetError('');
    setBudgetSavedMsg('');

    if (!budgetInput.trim()) {
      setMonthlyBudget(null);
      setBudgetSavedMsg('Monthly budget cleared.');
      return;
    }

    const centavos = parsePesoToCentavos(budgetInput);
    if (centavos === null) {
      setBudgetError('Please enter a valid positive budget amount in ₱.');
      return;
    }

    setMonthlyBudget(centavos);
    setBudgetSavedMsg('Monthly budget updated.');
  };

  return (
    <div className="space-y-6">
      {/* Month Picker */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Monthly Report — {formatMonthYear(selectedMonth)}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Period: {formatDisplayDate(report.monthRange.start)} –{' '}
            {formatDisplayDate(report.monthRange.end)}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label
            htmlFor="report-month"
            className="text-xs font-medium text-slate-600 dark:text-slate-300"
          >
            Select Month
          </label>
          <input
            id="report-month"
            type="month"
            value={selectedMonth}
            onChange={(e) => {
              if (e.target.value) setSelectedMonth(e.target.value);
            }}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num text-slate-900 dark:text-white"
          />
        </div>
      </section>

      {/* Budget Monitoring Section */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Monthly Spending Budget
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Set a monthly limit to get early warnings before overspending.
            </p>
          </div>

          <form onSubmit={handleSaveBudget} className="flex flex-wrap items-center gap-2">
            <label htmlFor="budget-input" className="sr-only">
              Monthly budget in Philippine Pesos
            </label>
            <input
              id="budget-input"
              type="text"
              inputMode="decimal"
              value={budgetInput}
              onChange={(e) => setBudgetInput(e.target.value)}
              placeholder="e.g. 20000"
              className="w-40 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-medium transition-colors"
            >
              Save Budget
            </button>
          </form>
        </div>

        {budgetError && (
          <p role="alert" className="text-xs text-red-600 dark:text-red-400">
            {budgetError}
          </p>
        )}
        {budgetSavedMsg && (
          <p className="text-xs text-emerald-700 dark:text-emerald-400">{budgetSavedMsg}</p>
        )}

        {budgetStatus ? (
          <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Monthly Budget</p>
                <p className="mt-1 font-mono-num text-lg font-semibold text-slate-900 dark:text-white">
                  {formatCentavos(budgetStatus.budgetCentavos)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Amount Spent</p>
                <p className="mt-1 font-mono-num text-lg font-semibold text-rose-700 dark:text-rose-400">
                  {formatCentavos(budgetStatus.spentCentavos)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Remaining Budget</p>
                <p
                  className={`mt-1 font-mono-num text-lg font-semibold ${
                    budgetStatus.remainingCentavos < 0
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {formatCentavos(budgetStatus.remainingCentavos)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Consumed</p>
                <p className="mt-1 font-mono-num text-lg font-semibold text-slate-900 dark:text-white">
                  {budgetStatus.percentConsumed}%
                </p>
              </div>
            </div>

            <div className="h-3 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all ${
                  budgetStatus.level === 'exceeded'
                    ? 'bg-red-600'
                    : budgetStatus.level === 'approaching'
                    ? 'bg-amber-500'
                    : 'bg-teal-600'
                }`}
                style={{ width: `${Math.min(100, budgetStatus.percentConsumed)}%` }}
              />
            </div>

            <div
              role="status"
              className={`flex items-center gap-2 text-xs font-medium ${
                budgetStatus.level === 'exceeded'
                  ? 'text-red-600 dark:text-red-400'
                  : budgetStatus.level === 'approaching'
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {budgetStatus.level === 'healthy' ? (
                <>
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Within budget — spending is on track for {formatMonthYear(selectedMonth)}.</span>
                </>
              ) : budgetStatus.level === 'approaching' ? (
                <>
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    Warning: You have used {budgetStatus.percentConsumed}% of your monthly budget.
                  </span>
                </>
              ) : (
                <>
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    Budget Exceeded by{' '}
                    {formatCentavos(Math.abs(budgetStatus.remainingCentavos))}.
                  </span>
                </>
              )}
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
            No monthly budget set yet. Enter an amount above and click Save Budget to monitor
            spending limits.
          </p>
        )}
      </section>

      {/* Monthly Report Summary + Previous Month Comparison */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Actual Monthly Income
          </p>
          <p className="mt-2 font-mono-num text-xl font-bold text-emerald-700 dark:text-emerald-400">
            {formatCentavos(report.totalIncomeCentavos)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono-num">
            Prev month: {formatCentavos(report.previousMonthIncomeCentavos)}
            {report.incomeChangePercent !== null &&
              ` (${report.incomeChangePercent >= 0 ? '+' : ''}${report.incomeChangePercent}%)`}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Actual Monthly Expenses
          </p>
          <p className="mt-2 font-mono-num text-xl font-bold text-rose-700 dark:text-rose-400">
            {formatCentavos(report.totalExpenseCentavos)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono-num">
            Prev month: {formatCentavos(report.previousMonthExpenseCentavos)}
            {report.expenseChangePercent !== null &&
              ` (${report.expenseChangePercent >= 0 ? '+' : ''}${report.expenseChangePercent}%)`}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Actual Remaining Balance
          </p>
          <p
            className={`mt-2 font-mono-num text-xl font-bold ${
              report.remainingBalanceCentavos < 0
                ? 'text-rose-700 dark:text-rose-400'
                : 'text-slate-900 dark:text-white'
            }`}
          >
            {formatCentavos(report.remainingBalanceCentavos)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            Income minus actual expenses
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Highest Spending Category
          </p>
          <p className="mt-2 font-display text-lg font-bold text-slate-900 dark:text-white truncate">
            {report.highestSpendingCategory?.category ?? '—'}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono-num">
            {report.highestSpendingCategory
              ? `${formatCentavos(report.highestSpendingCategory.amountCentavos)} (${
                  report.highestSpendingCategory.percentage
                }%)`
              : 'No expenses recorded'}
          </p>
        </div>
      </section>

      {/* Upcoming Commitments vs Projected Spending Separation */}
      <section
        aria-label="Future commitments and projected spending"
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Commitments &amp; Projected Spending
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {report.isHistoricalMonth
                ? 'Historical months reflect actual recorded spending only — unpaid future expenses are never counted retroactively.'
                : 'Separates paid actual expenses from upcoming unpaid commitments for planning.'}
            </p>
          </div>
          <span className="text-xs font-medium text-teal-700 dark:text-teal-400 whitespace-nowrap">
            {report.isHistoricalMonth ? 'Historical (Actual Only)' : 'Actual vs Projected'}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Actual Spending</p>
            <p className="mt-1 font-mono-num text-lg font-semibold text-rose-700 dark:text-rose-400">
              {formatCentavos(report.totalExpenseCentavos)}
            </p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500">Confirmed payments</p>
          </div>

          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Upcoming Commitments</p>
            <p
              data-testid="report-upcoming-commitments"
              className="mt-1 font-mono-num text-lg font-semibold text-amber-600 dark:text-amber-400"
            >
              {formatCentavos(report.unpaidFutureExpenseCentavos)}
            </p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500">
              {report.isHistoricalMonth ? 'Excluded for past month' : 'Unpaid future bills'}
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Projected Total Spending</p>
            <p
              data-testid="report-projected-spending"
              className="mt-1 font-mono-num text-lg font-semibold text-slate-900 dark:text-white"
            >
              {formatCentavos(report.projectedTotalExpenseCentavos)}
            </p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500">
              Actual + upcoming commitments
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Projected Remaining Balance
            </p>
            <p
              data-testid="report-projected-balance"
              className={`mt-1 font-mono-num text-lg font-semibold ${
                report.projectedRemainingBalanceCentavos < 0
                  ? 'text-rose-700 dark:text-rose-400'
                  : 'text-teal-700 dark:text-teal-400'
              }`}
            >
              {formatCentavos(report.projectedRemainingBalanceCentavos)}
            </p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500">
              After unpaid commitments
            </p>
          </div>
        </div>
      </section>

      {/* Daily Spending Breakdown Chart + Category Table */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Daily Spending Breakdown
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Day-by-day expense totals across {formatMonthYear(selectedMonth)}
          </p>

          {activeSpendingDays.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
              No daily expenses recorded for {formatMonthYear(selectedMonth)}.
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              <div className="h-36 flex items-end gap-1 border-b border-slate-200 dark:border-slate-800 pb-1">
                {report.dailyBreakdown.map((day) => {
                  const pct =
                    day.expenseCentavos > 0
                      ? Math.max(5, (day.expenseCentavos / maxDailyCentavos) * 100)
                      : 0;
                  return (
                    <div
                      key={day.date}
                      className="flex-1 h-full flex items-end justify-center"
                      title={`${formatDisplayDate(day.date)}: ${formatCentavos(
                        day.expenseCentavos
                      )}`}
                    >
                      <div
                        style={{ height: `${pct}%` }}
                        className="w-full rounded-t-xs bg-teal-600/85 dark:bg-teal-500/85 hover:bg-teal-500"
                      />
                    </div>
                  );
                })}
              </div>

              {report.dailyBreakdown.length > 0 && (
                <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                  <span>{formatDisplayDate(report.dailyBreakdown[0].date).slice(0, 5)}</span>
                  <span>
                    {formatDisplayDate(
                      report.dailyBreakdown[Math.floor(report.dailyBreakdown.length / 2)].date
                    ).slice(0, 5)}
                  </span>
                  <span>
                    {formatDisplayDate(
                      report.dailyBreakdown[report.dailyBreakdown.length - 1].date
                    ).slice(0, 5)}
                  </span>
                </div>
              )}

              <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {activeSpendingDays
                  .slice()
                  .reverse()
                  .map((d) => (
                    <div
                      key={d.date}
                      className="py-2 flex items-center justify-between"
                    >
                      <span className="font-mono-num text-slate-600 dark:text-slate-300">
                        {formatDisplayDate(d.date)}
                      </span>
                      <span className="font-mono-num font-semibold text-slate-900 dark:text-white">
                        {formatCentavos(d.expenseCentavos)}
                      </span>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Category Breakdown
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Share of monthly expenses per category
          </p>

          {report.categoryBreakdown.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
              No categorized expenses recorded for {formatMonthYear(selectedMonth)}.
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pr-4">Category</th>
                    <th className="py-2.5 px-3 text-right">Count</th>
                    <th className="py-2.5 px-3 text-right">Share</th>
                    <th className="py-2.5 pl-4 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {report.categoryBreakdown.map((c) => (
                    <tr key={c.category}>
                      <td className="py-2.5 pr-4 font-medium text-slate-800 dark:text-slate-200">
                        {c.category}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num text-xs text-slate-500 dark:text-slate-400">
                        {c.count}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num text-xs text-slate-500 dark:text-slate-400">
                        {c.percentage}%
                      </td>
                      <td className="py-2.5 pl-4 text-right font-mono-num font-semibold text-slate-900 dark:text-white">
                        {formatCentavos(c.amountCentavos)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
