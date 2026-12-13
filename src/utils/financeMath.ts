import type { DateRange, FutureExpenseRecord, TransactionRecord } from '../types/finance';
import { isFutureExpenseApplicableToPeriod } from './futureExpenseLogic';
import {
  getManilaMonthRange,
  getManilaWeekRange,
  getPreviousMonthRange,
  isDateInRange,
  listDatesInRange,
} from './manilaDate';

/**
 * Parses a Peso decimal input (e.g. "1250.50", "1,250.5") into integer centavos.
 * Rejects negative, zero, NaN, Infinity, or >2 decimal places.
 */
export function parsePesoToCentavos(raw: string | number): number | null {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw <= 0) return null;
    const rounded = Math.round(raw * 100);
    // Verify no sub-centavo precision loss beyond float noise
    if (Math.abs(raw * 100 - rounded) > 1e-6) return null;
    return rounded > 0 ? rounded : null;
  }

  const cleaned = raw.replace(/,/g, '').replace(/₱/g, '').trim();
  if (!cleaned) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;

  const [wholePart, fracPart = ''] = cleaned.split('.');
  const whole = Number.parseInt(wholePart, 10);
  const frac = Number.parseInt(fracPart.padEnd(2, '0'), 10);
  if (!Number.isSafeInteger(whole) || !Number.isSafeInteger(frac)) return null;

  const centavos = whole * 100 + frac;
  if (!Number.isSafeInteger(centavos) || centavos <= 0) return null;
  return centavos;
}

export function centavosToInputString(centavos: number): string {
  const abs = Math.abs(Math.round(centavos));
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  return frac === 0 ? `${whole}` : `${whole}.${String(frac).padStart(2, '0')}`;
}

export function formatCentavos(
  centavos: number,
  options?: { showSign?: boolean; compact?: boolean }
): string {
  const safe = Math.round(centavos);
  const isNegative = safe < 0;
  const absPesos = Math.abs(safe) / 100;

  if (options?.compact && absPesos >= 10000) {
    const sign = isNegative ? '-' : options?.showSign && safe > 0 ? '+' : '';
    const formatted =
      absPesos >= 1_000_000
        ? `${(absPesos / 1_000_000).toFixed(1)}M`
        : `${(absPesos / 1_000).toFixed(1)}k`;
    return `${sign}₱${formatted}`;
  }

  const formattedNumber = new Intl.NumberFormat('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(absPesos);

  if (isNegative) return `-₱${formattedNumber}`;
  if (options?.showSign && safe > 0) return `+₱${formattedNumber}`;
  return `₱${formattedNumber}`;
}

export interface CategoryDistributionItem {
  category: string;
  amountCentavos: number;
  percentage: number;
  count: number;
}

export interface DailySeriesPoint {
  date: string;
  incomeCentavos: number;
  expenseCentavos: number;
}

export interface FinancialSummary {
  totalIncomeCentavos: number;
  totalExpenseCentavos: number;
  remainingBalanceCentavos: number;
  unpaidFutureExpenseCentavos: number;
  unpaidFutureExpenseCount: number;
  projectedRemainingBalanceCentavos: number;
  projectedTotalExpenseCentavos: number;
  netSavingsCentavos: number;
  savingsRatePercent: number | null;
  transactionCount: number;
  incomeCount: number;
  expenseCount: number;
  dailyExpenseCentavos: number;
  weeklyExpenseCentavos: number;
  monthlyExpenseCentavos: number;
  categoryBreakdown: CategoryDistributionItem[];
  dailySeries: DailySeriesPoint[];
}

export function calculateFinancialSummary(
  transactions: TransactionRecord[],
  activeRange: DateRange,
  referenceDayIso: string,
  futureExpenses: FutureExpenseRecord[] = []
): FinancialSummary {
  const weekRange = getManilaWeekRange(referenceDayIso);
  const monthRange = getManilaMonthRange(referenceDayIso);

  let totalIncomeCentavos = 0;
  let totalExpenseCentavos = 0;
  let incomeCount = 0;
  let expenseCount = 0;

  let dailyExpenseCentavos = 0;
  let weeklyExpenseCentavos = 0;
  let monthlyExpenseCentavos = 0;

  const categoryMap = new Map<string, { amountCentavos: number; count: number }>();
  const dailyMap = new Map<string, { incomeCentavos: number; expenseCentavos: number }>();

  for (const tx of transactions) {
    if (tx.type === 'expense') {
      if (tx.date === referenceDayIso) {
        dailyExpenseCentavos += tx.amountCentavos;
      }
      if (isDateInRange(tx.date, weekRange)) {
        weeklyExpenseCentavos += tx.amountCentavos;
      }
      if (isDateInRange(tx.date, monthRange)) {
        monthlyExpenseCentavos += tx.amountCentavos;
      }
    }

    if (!isDateInRange(tx.date, activeRange)) continue;

    const dayBucket = dailyMap.get(tx.date) ?? { incomeCentavos: 0, expenseCentavos: 0 };
    if (tx.type === 'income') {
      totalIncomeCentavos += tx.amountCentavos;
      incomeCount += 1;
      dayBucket.incomeCentavos += tx.amountCentavos;
    } else {
      totalExpenseCentavos += tx.amountCentavos;
      expenseCount += 1;
      dayBucket.expenseCentavos += tx.amountCentavos;

      const existing = categoryMap.get(tx.category) ?? { amountCentavos: 0, count: 0 };
      existing.amountCentavos += tx.amountCentavos;
      existing.count += 1;
      categoryMap.set(tx.category, existing);
    }
    dailyMap.set(tx.date, dayBucket);
  }

  let unpaidFutureExpenseCentavos = 0;
  let unpaidFutureExpenseCount = 0;
  for (const fe of futureExpenses) {
    if (isFutureExpenseApplicableToPeriod(fe, activeRange, referenceDayIso)) {
      unpaidFutureExpenseCentavos += fe.expectedAmountCentavos;
      unpaidFutureExpenseCount += 1;
    }
  }

  const remainingBalanceCentavos = totalIncomeCentavos - totalExpenseCentavos;
  const projectedRemainingBalanceCentavos =
    remainingBalanceCentavos - unpaidFutureExpenseCentavos;
  const projectedTotalExpenseCentavos =
    totalExpenseCentavos + unpaidFutureExpenseCentavos;

  const netSavingsCentavos = Math.max(0, remainingBalanceCentavos);
  const savingsRatePercent =
    totalIncomeCentavos > 0
      ? Math.round((remainingBalanceCentavos / totalIncomeCentavos) * 1000) / 10
      : null;

  const categoryBreakdown: CategoryDistributionItem[] = Array.from(categoryMap.entries())
    .map(([category, info]) => ({
      category,
      amountCentavos: info.amountCentavos,
      percentage:
        totalExpenseCentavos > 0
          ? Math.round((info.amountCentavos / totalExpenseCentavos) * 1000) / 10
          : 0,
      count: info.count,
    }))
    .sort((a, b) => b.amountCentavos - a.amountCentavos);

  const rangeDates = listDatesInRange(activeRange);
  const dailySeries: DailySeriesPoint[] =
    rangeDates.length <= 62
      ? rangeDates.map((date) => {
          const bucket = dailyMap.get(date);
          return {
            date,
            incomeCentavos: bucket?.incomeCentavos ?? 0,
            expenseCentavos: bucket?.expenseCentavos ?? 0,
          };
        })
      : Array.from(dailyMap.entries())
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([date, bucket]) => ({
            date,
            incomeCentavos: bucket.incomeCentavos,
            expenseCentavos: bucket.expenseCentavos,
          }));

  return {
    totalIncomeCentavos,
    totalExpenseCentavos,
    remainingBalanceCentavos,
    unpaidFutureExpenseCentavos,
    unpaidFutureExpenseCount,
    projectedRemainingBalanceCentavos,
    projectedTotalExpenseCentavos,
    netSavingsCentavos,
    savingsRatePercent,
    transactionCount: incomeCount + expenseCount,
    incomeCount,
    expenseCount,
    dailyExpenseCentavos,
    weeklyExpenseCentavos,
    monthlyExpenseCentavos,
    categoryBreakdown,
    dailySeries,
  };
}

export interface MonthlyReport {
  monthRange: DateRange;
  previousMonthRange: DateRange;
  totalIncomeCentavos: number;
  totalExpenseCentavos: number;
  remainingBalanceCentavos: number;
  unpaidFutureExpenseCentavos: number;
  projectedTotalExpenseCentavos: number;
  projectedRemainingBalanceCentavos: number;
  isHistoricalMonth: boolean;
  highestSpendingCategory: CategoryDistributionItem | null;
  categoryBreakdown: CategoryDistributionItem[];
  dailyBreakdown: Array<{ date: string; expenseCentavos: number; incomeCentavos: number }>;
  previousMonthIncomeCentavos: number;
  previousMonthExpenseCentavos: number;
  expenseChangePercent: number | null;
  incomeChangePercent: number | null;
}

export function calculateMonthlyReport(
  transactions: TransactionRecord[],
  monthReferenceIso: string,
  futureExpenses: FutureExpenseRecord[] = [],
  todayIso: string = monthReferenceIso
): MonthlyReport {
  const monthRange = getManilaMonthRange(monthReferenceIso);
  const previousMonthRange = getPreviousMonthRange(monthReferenceIso);
  const isHistoricalMonth = monthRange.end < todayIso;

  const currentSummary = calculateFinancialSummary(
    transactions,
    monthRange,
    todayIso,
    isHistoricalMonth ? [] : futureExpenses
  );
  const prevSummary = calculateFinancialSummary(
    transactions,
    previousMonthRange,
    previousMonthRange.end,
    []
  );

  const expenseChangePercent =
    prevSummary.totalExpenseCentavos > 0
      ? Math.round(
          ((currentSummary.totalExpenseCentavos - prevSummary.totalExpenseCentavos) /
            prevSummary.totalExpenseCentavos) *
            1000
        ) / 10
      : null;

  const incomeChangePercent =
    prevSummary.totalIncomeCentavos > 0
      ? Math.round(
          ((currentSummary.totalIncomeCentavos - prevSummary.totalIncomeCentavos) /
            prevSummary.totalIncomeCentavos) *
            1000
        ) / 10
      : null;

  return {
    monthRange,
    previousMonthRange,
    totalIncomeCentavos: currentSummary.totalIncomeCentavos,
    totalExpenseCentavos: currentSummary.totalExpenseCentavos,
    remainingBalanceCentavos: currentSummary.remainingBalanceCentavos,
    unpaidFutureExpenseCentavos: currentSummary.unpaidFutureExpenseCentavos,
    projectedTotalExpenseCentavos: currentSummary.projectedTotalExpenseCentavos,
    projectedRemainingBalanceCentavos: currentSummary.projectedRemainingBalanceCentavos,
    isHistoricalMonth,
    highestSpendingCategory: currentSummary.categoryBreakdown[0] ?? null,
    categoryBreakdown: currentSummary.categoryBreakdown,
    dailyBreakdown: currentSummary.dailySeries,
    previousMonthIncomeCentavos: prevSummary.totalIncomeCentavos,
    previousMonthExpenseCentavos: prevSummary.totalExpenseCentavos,
    expenseChangePercent,
    incomeChangePercent,
  };
}

export interface BudgetStatus {
  budgetCentavos: number;
  spentCentavos: number;
  remainingCentavos: number;
  percentConsumed: number;
  level: 'healthy' | 'approaching' | 'exceeded';
}

export function evaluateBudgetStatus(
  budgetCentavos: number | null,
  spentCentavos: number
): BudgetStatus | null {
  if (budgetCentavos === null || budgetCentavos <= 0) return null;
  const remainingCentavos = budgetCentavos - spentCentavos;
  const percentConsumed = Math.round((spentCentavos / budgetCentavos) * 1000) / 10;
  let level: BudgetStatus['level'] = 'healthy';
  if (spentCentavos > budgetCentavos) {
    level = 'exceeded';
  } else if (percentConsumed >= 80) {
    level = 'approaching';
  }
  return {
    budgetCentavos,
    spentCentavos,
    remainingCentavos,
    percentConsumed,
    level,
  };
}
