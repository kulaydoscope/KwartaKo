import type {
  ArrivalIndicator,
  DeliveryRecord,
  DeliveryStatus,
  TransactionRecord,
} from '../types/finance';
import { diffDaysISO } from './manilaDate';

export function getDeliveryArrivalIndicator(
  delivery: Pick<DeliveryRecord, 'status' | 'expectedDeliveryDate'>,
  todayIso: string
): ArrivalIndicator {
  if (delivery.status === 'Delivered') return 'Delivered';
  if (delivery.status === 'Cancelled') return 'Cancelled';

  const daysUntil = diffDaysISO(delivery.expectedDeliveryDate, todayIso);
  if (daysUntil < 0) return 'Delayed';
  if (daysUntil === 0) return 'Arriving Today';
  if (daysUntil === 1) return 'Arriving Tomorrow';
  if (daysUntil <= 3) return 'Arriving Soon';
  return 'On Schedule';
}

export function isDeliveryOverdue(
  delivery: Pick<DeliveryRecord, 'status' | 'expectedDeliveryDate'>,
  todayIso: string
): boolean {
  if (delivery.status === 'Delivered' || delivery.status === 'Cancelled') {
    return false;
  }
  return diffDaysISO(delivery.expectedDeliveryDate, todayIso) < 0;
}

export function isDeliveryActive(status: DeliveryStatus): boolean {
  return status !== 'Delivered' && status !== 'Cancelled';
}

export function filterAndSortDeliveries(
  deliveries: DeliveryRecord[],
  options: {
    search?: string;
    statusFilter?: DeliveryStatus | 'ALL' | 'ACTIVE' | 'DELAYED';
    todayIso: string;
    sortOrder?: 'expected_asc' | 'expected_desc' | 'order_desc' | 'amount_desc';
  }
): DeliveryRecord[] {
  const query = (options.search ?? '').trim().toLowerCase();
  const statusFilter = options.statusFilter ?? 'ALL';
  const sortOrder = options.sortOrder ?? 'expected_asc';

  const filtered = deliveries.filter((d) => {
    if (query) {
      const hay = `${d.itemName} ${d.trackingNumber ?? ''} ${d.notes}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }

    if (statusFilter === 'ACTIVE') {
      if (!isDeliveryActive(d.status)) return false;
    } else if (statusFilter === 'DELAYED') {
      if (!isDeliveryOverdue(d, options.todayIso)) return false;
    } else if (statusFilter !== 'ALL') {
      if (d.status !== statusFilter) return false;
    }

    return true;
  });

  return [...filtered].sort((a, b) => {
    switch (sortOrder) {
      case 'expected_asc':
        return (
          a.expectedDeliveryDate.localeCompare(b.expectedDeliveryDate) ||
          b.createdAt.localeCompare(a.createdAt)
        );
      case 'expected_desc':
        return (
          b.expectedDeliveryDate.localeCompare(a.expectedDeliveryDate) ||
          b.createdAt.localeCompare(a.createdAt)
        );
      case 'order_desc':
        return (
          b.orderDate.localeCompare(a.orderDate) || b.createdAt.localeCompare(a.createdAt)
        );
      case 'amount_desc':
        return (
          b.amountCentavos - a.amountCentavos ||
          a.expectedDeliveryDate.localeCompare(b.expectedDeliveryDate)
        );
    }
  });
}

export function buildLinkedExpenseFromDelivery(
  delivery: DeliveryRecord,
  expenseId: string,
  existingExpense?: TransactionRecord
): TransactionRecord {
  const nowIso = new Date().toISOString();
  const description = delivery.itemName.trim();
  const noteParts = [`Shopee Order`];
  if (delivery.trackingNumber) noteParts.push(`Tracking: ${delivery.trackingNumber}`);
  if (delivery.notes.trim()) noteParts.push(delivery.notes.trim());

  return {
    id: expenseId,
    type: 'expense',
    description,
    amountCentavos: delivery.amountCentavos,
    date: delivery.orderDate,
    category: existingExpense?.category || 'Shopping',
    notes: noteParts.join(' · '),
    linkedDeliveryId: delivery.id,
    createdAt: existingExpense?.createdAt ?? nowIso,
    updatedAt: nowIso,
  };
}

export function calculateTotalShopeeSpend(deliveries: DeliveryRecord[]): number {
  return deliveries
    .filter((d) => d.status !== 'Cancelled')
    .reduce((sum, d) => sum + d.amountCentavos, 0);
}
