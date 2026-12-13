import type { DateFilterPreset, DateRange } from '../types/finance';

export const MANILA_TIMEZONE = 'Asia/Manila';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Returns today's calendar date (YYYY-MM-DD) in Asia/Manila timezone.
 */
export function getManilaTodayISO(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: MANILA_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function isValidISODate(dateStr: string): boolean {
  if (!ISO_DATE_RE.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/**
 * Formats YYYY-MM-DD as Philippine DD/MM/YYYY.
 */
export function formatDisplayDate(isoDate: string): string {
  if (!isValidISODate(isoDate)) return isoDate || '—';
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

export function formatShortDate(isoDate: string): string {
  if (!isValidISODate(isoDate)) return isoDate || '—';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('en-PH', {
    timeZone: 'UTC',
    day: '2-digit',
    month: 'short',
  }).format(dt);
}

export function formatMonthYear(yearMonth: string): string {
  const [y, m] = yearMonth.split('-').map(Number);
  if (!y || !m) return yearMonth;
  const dt = new Date(Date.UTC(y, m - 1, 1));
  return new Intl.DateTimeFormat('en-PH', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(dt);
}

export function addDaysISO(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = String(dt.getUTCFullYear()).padStart(4, '0');
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Returns integer calendar day difference (targetIso - baseIso).
 */
export function diffDaysISO(targetIso: string, baseIso: string): number {
  const [ty, tm, td] = targetIso.split('-').map(Number);
  const [by, bm, bd] = baseIso.split('-').map(Number);
  const tMs = Date.UTC(ty, tm - 1, td);
  const bMs = Date.UTC(by, bm - 1, bd);
  return Math.round((tMs - bMs) / 86_400_000);
}

/**
 * Monday–Sunday week range containing the reference YYYY-MM-DD date.
 */
export function getManilaWeekRange(referenceIso: string): DateRange {
  const [y, m, d] = referenceIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayOfWeek = dt.getUTCDay(); // 0=Sun, 1=Mon, ...
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const start = addDaysISO(referenceIso, diffToMonday);
  const end = addDaysISO(start, 6);
  return { start, end };
}

/**
 * Calendar month range containing the reference YYYY-MM-DD date.
 */
export function getManilaMonthRange(referenceIso: string): DateRange {
  const [y, m] = referenceIso.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, '0');
  return {
    start: `${y}-${mm}-01`,
    end: `${y}-${mm}-${String(lastDay).padStart(2, '0')}`,
  };
}

export function getPreviousMonthRange(referenceIso: string): DateRange {
  const [y, m] = referenceIso.split('-').map(Number);
  const prevYear = m === 1 ? y - 1 : y;
  const prevMonth = m === 1 ? 12 : m - 1;
  const lastDay = new Date(Date.UTC(prevYear, prevMonth, 0)).getUTCDate();
  const mm = String(prevMonth).padStart(2, '0');
  return {
    start: `${prevYear}-${mm}-01`,
    end: `${prevYear}-${mm}-${String(lastDay).padStart(2, '0')}`,
  };
}

export function resolveDateRange(
  preset: DateFilterPreset,
  todayIso: string,
  customRange?: DateRange
): DateRange {
  switch (preset) {
    case 'today':
      return { start: todayIso, end: todayIso };
    case 'week':
      return getManilaWeekRange(todayIso);
    case 'month':
      return getManilaMonthRange(todayIso);
    case 'prev_month':
      return getPreviousMonthRange(todayIso);
    case 'custom': {
      const start =
        customRange && isValidISODate(customRange.start) ? customRange.start : todayIso;
      const end =
        customRange && isValidISODate(customRange.end) ? customRange.end : start;
      return start <= end ? { start, end } : { start: end, end: start };
    }
  }
}

export function isDateInRange(dateIso: string, range: DateRange): boolean {
  return dateIso >= range.start && dateIso <= range.end;
}

export function listDatesInRange(range: DateRange): string[] {
  const diff = diffDaysISO(range.end, range.start);
  if (diff < 0) return [];
  const capped = Math.min(diff, 366);
  const out: string[] = [];
  for (let i = 0; i <= capped; i++) {
    out.push(addDaysISO(range.start, i));
  }
  return out;
}
