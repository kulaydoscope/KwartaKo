import React, { useState } from 'react';
import type { CategoryDistributionItem, DailySeriesPoint } from '../utils/financeMath';
import { formatCentavos } from '../utils/financeMath';
import { formatDisplayDate, formatShortDate } from '../utils/manilaDate';

const CATEGORY_COLORS = [
  '#0F766E', // teal-700
  '#2563EB', // blue-600
  '#EA580C', // orange-600
  '#7C3AED', // violet-600
  '#D97706', // amber-600
  '#DB2777', // pink-600
  '#0891B2', // cyan-600
  '#4F46E5', // indigo-600
  '#65A30D', // lime-600
  '#64748B', // slate-500
];

interface IncomeVsExpenseChartProps {
  series: DailySeriesPoint[];
  totalIncomeCentavos: number;
  totalExpenseCentavos: number;
}

export function IncomeVsExpenseChart({
  series,
  totalIncomeCentavos,
  totalExpenseCentavos,
}: IncomeVsExpenseChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const hasAnyData = totalIncomeCentavos > 0 || totalExpenseCentavos > 0;
  if (!hasAnyData) {
    return (
      <div className="h-56 flex flex-col items-center justify-center text-center px-4">
        <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
          No activity in this date range
        </p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Record income or expenses to compare cash flow across your selected dates.
        </p>
      </div>
    );
  }

  // Show up to 14 grouped bars cleanly (compress into evenly spaced points if > 14 days)
  const displayPoints: Array<{ label: string; fullDate: string; income: number; expense: number }> =
    series.length <= 16
      ? series.map((pt) => ({
          label: formatShortDate(pt.date),
          fullDate: formatDisplayDate(pt.date),
          income: pt.incomeCentavos,
          expense: pt.expenseCentavos,
        }))
      : (() => {
          // Group into weekly/bucketed bars so chart stays readable
          const bucketCount = 12;
          const bucketSize = Math.ceil(series.length / bucketCount);
          const buckets: Array<{
            label: string;
            fullDate: string;
            income: number;
            expense: number;
          }> = [];
          for (let i = 0; i < series.length; i += bucketSize) {
            const slice = series.slice(i, i + bucketSize);
            const first = slice[0].date;
            const last = slice[slice.length - 1].date;
            buckets.push({
              label: formatShortDate(first),
              fullDate:
                first === last
                  ? formatDisplayDate(first)
                  : `${formatDisplayDate(first)} – ${formatDisplayDate(last)}`,
              income: slice.reduce((s, x) => s + x.incomeCentavos, 0),
              expense: slice.reduce((s, x) => s + x.expenseCentavos, 0),
            });
          }
          return buckets;
        })();

  const maxCentavos = Math.max(
    100,
    ...displayPoints.map((d) => Math.max(d.income, d.expense))
  );

  const hovered = hoveredIdx !== null ? displayPoints[hoveredIdx] : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 dark:bg-emerald-500 inline-block" />
            Income ({formatCentavos(totalIncomeCentavos)})
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <span className="w-2.5 h-2.5 rounded-xs bg-rose-600 dark:bg-rose-500 inline-block" />
            Expenses ({formatCentavos(totalExpenseCentavos)})
          </span>
        </div>
        {hovered ? (
          <span className="font-mono-num text-slate-700 dark:text-slate-200">
            {hovered.fullDate} · In {formatCentavos(hovered.income)} / Out{' '}
            {formatCentavos(hovered.expense)}
          </span>
        ) : (
          <span className="text-slate-400 dark:text-slate-500">Hover bars for exact amounts</span>
        )}
      </div>

      <div className="h-48 flex items-end gap-1.5 sm:gap-2 pt-4 pb-1 border-b border-slate-200 dark:border-slate-800">
        {displayPoints.map((pt, idx) => {
          const incomePct = pt.income > 0 ? Math.max(4, (pt.income / maxCentavos) * 100) : 0;
          const expensePct = pt.expense > 0 ? Math.max(4, (pt.expense / maxCentavos) * 100) : 0;
          return (
            <div
              key={idx}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="flex-1 h-full flex flex-col justify-end items-center group cursor-default min-w-0"
            >
              <div className="w-full h-full flex items-end justify-center gap-0.5 sm:gap-1 px-0.5">
                <div
                  style={{ height: `${incomePct}%` }}
                  className="w-1/2 max-w-4 rounded-t-xs bg-emerald-600/90 dark:bg-emerald-500/90 group-hover:bg-emerald-500 transition-all"
                  title={`Income: ${formatCentavos(pt.income)}`}
                />
                <div
                  style={{ height: `${expensePct}%` }}
                  className="w-1/2 max-w-4 rounded-t-xs bg-rose-600/90 dark:bg-rose-500/90 group-hover:bg-rose-500 transition-all"
                  title={`Expense: ${formatCentavos(pt.expense)}`}
                />
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
        {displayPoints
          .filter(
            (_, idx) =>
              displayPoints.length <= 6 ||
              idx === 0 ||
              idx === displayPoints.length - 1 ||
              idx % Math.ceil(displayPoints.length / 4) === 0
          )
          .map((pt, idx) => (
            <span key={idx} className="whitespace-nowrap">
              {pt.fullDate.slice(0, 5)}
            </span>
          ))}
      </div>
    </div>
  );
}

interface CategoryDistributionChartProps {
  breakdown: CategoryDistributionItem[];
  totalExpenseCentavos: number;
}

export function CategoryDistributionChart({
  breakdown,
  totalExpenseCentavos,
}: CategoryDistributionChartProps) {
  if (breakdown.length === 0 || totalExpenseCentavos <= 0) {
    return (
      <div className="h-56 flex flex-col items-center justify-center text-center px-4">
        <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
          No expense categories yet
        </p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Your spending breakdown by category will appear once expenses are recorded.
        </p>
      </div>
    );
  }

  // SVG Donut Ring calculations
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  let cumulativeOffset = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <div className="relative w-36 h-36 shrink-0">
        <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90" aria-label="Expense category distribution chart">
          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke="currentColor"
            className="text-slate-100 dark:text-slate-800"
            strokeWidth="18"
          />
          {breakdown.map((item, idx) => {
            const fraction = item.amountCentavos / totalExpenseCentavos;
            const segmentLen = fraction * circumference;
            const dashArray = `${segmentLen} ${circumference - segmentLen}`;
            const dashOffset = -cumulativeOffset;
            cumulativeOffset += segmentLen;
            const color = CATEGORY_COLORS[idx % CATEGORY_COLORS.length];
            return (
              <circle
                key={item.category}
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke={color}
                strokeWidth="18"
                strokeDasharray={dashArray}
                strokeDashoffset={dashOffset}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">Total</span>
          <span className="text-xs font-mono-num font-semibold text-slate-900 dark:text-white">
            {formatCentavos(totalExpenseCentavos, { compact: true })}
          </span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-2.5">
        {breakdown.slice(0, 6).map((item, idx) => {
          const color = CATEGORY_COLORS[idx % CATEGORY_COLORS.length];
          return (
            <div key={item.category} className="space-y-1">
              <div className="flex items-center justify-between text-xs gap-2">
                <span className="flex items-center gap-2 text-slate-700 dark:text-slate-200 truncate">
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: color }}
                  />
                  <span className="truncate">{item.category}</span>
                </span>
                <span className="font-mono-num text-slate-900 dark:text-white shrink-0">
                  {formatCentavos(item.amountCentavos)}{' '}
                  <span className="text-slate-400 dark:text-slate-500">
                    ({item.percentage.toFixed(1)}%)
                  </span>
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.min(100, item.percentage)}%`,
                    backgroundColor: color,
                  }}
                />
              </div>
            </div>
          );
        })}
        {breakdown.length > 6 && (
          <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
            +{breakdown.length - 6} more categories in Reports &amp; Budget
          </p>
        )}
      </div>
    </div>
  );
}
