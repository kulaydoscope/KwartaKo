import type {
  DateRange,
  DeliveryRecord,
  FutureExpenseDisplayStatus,
  FutureExpenseRecord,
  FutureExpenseStoredStatus,
  TransactionRecord,
} from '../types/finance';
import { diffDaysISO, getManilaMonthRange, getManilaWeekRange, isDateInRange } from './manilaDate';

export type FutureExpenseUrgency =
  | 'Overdue'
  | 'Due Today'
  | 'Due This Week'
  | 'Due This Month'
  | 'Scheduled'
  | 'Paid'
  | 'Cancelled';

export function getFutureExpenseDisplayStatus(
  fe: Pick<FutureExpenseRecord, 'status' | 'expectedPaymentDate'>,
  todayIso: string
): FutureExpenseDisplayStatus {
  if (fe.status === 'Paid') return 'Paid';
  if (fe.status === 'Cancelled') return 'Cancelled';
  const diff = diffDaysISO(fe.expectedPaymentDate, todayIso);
  if (diff < 0) return 'Overdue';
  if (diff === 0) return 'Due Today';
  return 'Upcoming';
}

export function getFutureExpenseUrgency(
  fe: Pick<FutureExpenseRecord, 'status' | 'expectedPaymentDate'>,
  todayIso: string
): FutureExpenseUrgency {
  if (fe.status === 'Paid') return 'Paid';
  if (fe.status === 'Cancelled') return 'Cancelled';
  const diff = diffDaysISO(fe.expectedPaymentDate, todayIso);
  if (diff < 0) return 'Overdue';
  if (diff === 0) return 'Due Today';

  const weekRange = getManilaWeekRange(todayIso);
  if (isDateInRange(fe.expectedPaymentDate, weekRange)) return 'Due This Week';

  const monthRange = getManilaMonthRange(todayIso);
  if (isDateInRange(fe.expectedPaymentDate, monthRange)) return 'Due This Month';

  return 'Scheduled';
}

/**
 * Determines whether an unpaid future expense applies to the selected reporting period.
 * - Paid and Cancelled records are never counted as unpaid commitments.
 * - Records whose expectedPaymentDate falls inside `range` are included.
 * - If `range` includes `todayIso`, overdue unpaid obligations (expectedPaymentDate < todayIso)
 *   are also included so projected balances never ignore unpaid overdue commitments.
 */
export function isFutureExpenseApplicableToPeriod(
  fe: Pick<FutureExpenseRecord, 'status' | 'expectedPaymentDate'>,
  range: DateRange,
  todayIso: string
): boolean {
  if (fe.status !== 'Pending') return false;
  if (isDateInRange(fe.expectedPaymentDate, range)) return true;
  const rangeCoversToday = range.start <= todayIso && todayIso <= range.end;
  if (rangeCoversToday && fe.expectedPaymentDate < todayIso) {
    return true;
  }
  return false;
}

export function filterAndSortFutureExpenses(
  records: FutureExpenseRecord[],
  options: {
    search?: string;
    categoryFilter?: string;
    statusFilter?: 'ALL' | FutureExpenseDisplayStatus;
    dateFilter?: string;
    todayIso: string;
  }
): FutureExpenseRecord[] {
  const q = (options.search ?? '').trim().toLowerCase();
  const cat = options.categoryFilter ?? 'ALL';
  const statusFilter = options.statusFilter ?? 'ALL';
  const specificDate = options.dateFilter ?? '';

  return records
    .filter((fe) => {
      if (cat !== 'ALL' && fe.category !== cat) return false;
      if (specificDate && fe.expectedPaymentDate !== specificDate) return false;
      if (statusFilter !== 'ALL') {
        const displayStatus = getFutureExpenseDisplayStatus(fe, options.todayIso);
        if (displayStatus !== statusFilter) return false;
      }
      if (q) {
        const hay = `${fe.description} ${fe.category} ${fe.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      // Pending items sorted earliest expected date first, then Paid/Cancelled
      const rank = (s: FutureExpenseStoredStatus) => (s === 'Pending' ? 0 : s === 'Paid' ? 1 : 2);
      const rDiff = rank(a.status) - rank(b.status);
      if (rDiff !== 0) return rDiff;
      return (
        a.expectedPaymentDate.localeCompare(b.expectedPaymentDate) ||
        b.createdAt.localeCompare(a.createdAt)
      );
    });
}

export function buildActualExpenseFromFutureExpense(
  fe: FutureExpenseRecord,
  expenseId: string,
  actualAmountCentavos: number,
  actualPaymentDate: string,
  existingExpense?: TransactionRecord
): TransactionRecord {
  const now = new Date().toISOString();
  return {
    id: expenseId,
    type: 'expense',
    description: fe.description.trim(),
    amountCentavos: actualAmountCentavos,
    date: actualPaymentDate,
    category: fe.category,
    notes: fe.notes.trim(),
    linkedDeliveryId: fe.linkedDeliveryId,
    linkedFutureExpenseId: fe.id,
    createdAt: existingExpense?.createdAt ?? now,
    updatedAt: now,
  };
}

export function buildFutureExpenseFromDelivery(
  delivery: DeliveryRecord,
  futureExpenseId: string,
  existing?: FutureExpenseRecord
): FutureExpenseRecord {
  const now = new Date().toISOString();
  const noteParts = ['Shopee Order'];
  if (delivery.trackingNumber) noteParts.push(`Tracking: ${delivery.trackingNumber}`);
  if (delivery.notes.trim()) noteParts.push(delivery.notes.trim());

  return {
    id: futureExpenseId,
    description: delivery.itemName.trim(),
    expectedAmountCentavos: delivery.amountCentavos,
    expectedPaymentDate: delivery.expectedDeliveryDate,
    category: existing?.category || 'Shopping',
    notes: noteParts.join(' · '),
    status: existing?.status ?? 'Pending',
    actualAmountCentavos: existing?.actualAmountCentavos,
    actualPaymentDate: existing?.actualPaymentDate,
    linkedExpenseId: existing?.linkedExpenseId,
    linkedDeliveryId: delivery.id,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
}
