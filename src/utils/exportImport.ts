import type {
  AppBackupPayload,
  AppPreferences,
  CategoryItem,
  DeliveryExpenseLinkMode,
  DeliveryRecord,
  DeliveryStatus,
  FutureExpenseRecord,
  FutureExpenseStoredStatus,
  TransactionRecord,
} from '../types/finance';
import { DELIVERY_STATUSES } from '../types/finance';
import { formatDisplayDate, isValidISODate } from './manilaDate';

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function centavosToDecimalString(centavos: number): string {
  return (Math.round(centavos) / 100).toFixed(2);
}

export function exportTransactionsToCsv(transactions: TransactionRecord[]): string {
  const headers = [
    'ID',
    'Date (DD/MM/YYYY)',
    'Type',
    'Description',
    'Category',
    'Amount (PHP)',
    'Notes',
    'Linked Delivery ID',
  ];

  const sorted = [...transactions].sort(
    (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
  );

  const rows = sorted.map((tx) => [
    escapeCsvCell(tx.id),
    escapeCsvCell(formatDisplayDate(tx.date)),
    escapeCsvCell(tx.type === 'income' ? 'Income' : 'Expense'),
    escapeCsvCell(tx.description),
    escapeCsvCell(tx.category),
    escapeCsvCell(centavosToDecimalString(tx.amountCentavos)),
    escapeCsvCell(tx.notes),
    escapeCsvCell(tx.linkedDeliveryId ?? ''),
  ]);

  return [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.join(','))].join('\r\n');
}

export function exportDeliveriesToCsv(deliveries: DeliveryRecord[]): string {
  const headers = [
    'ID',
    'Item Name',
    'Order Amount (PHP)',
    'Order Date (DD/MM/YYYY)',
    'Expected Delivery (DD/MM/YYYY)',
    'Actual Delivery (DD/MM/YYYY)',
    'Status',
    'Tracking Number',
    'Linked Expense ID',
    'Notes',
  ];

  const sorted = [...deliveries].sort((a, b) =>
    a.expectedDeliveryDate.localeCompare(b.expectedDeliveryDate)
  );

  const rows = sorted.map((d) => [
    escapeCsvCell(d.id),
    escapeCsvCell(d.itemName),
    escapeCsvCell(centavosToDecimalString(d.amountCentavos)),
    escapeCsvCell(formatDisplayDate(d.orderDate)),
    escapeCsvCell(formatDisplayDate(d.expectedDeliveryDate)),
    escapeCsvCell(d.actualDeliveryDate ? formatDisplayDate(d.actualDeliveryDate) : ''),
    escapeCsvCell(d.status),
    escapeCsvCell(d.trackingNumber ?? ''),
    escapeCsvCell(d.linkedExpenseId ?? ''),
    escapeCsvCell(d.notes),
  ]);

  return [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.join(','))].join('\r\n');
}

export function exportFutureExpensesToCsv(futureExpenses: FutureExpenseRecord[]): string {
  const headers = [
    'ID',
    'Description',
    'Expected Amount (PHP)',
    'Expected Payment Date (DD/MM/YYYY)',
    'Category',
    'Status',
    'Actual Amount (PHP)',
    'Actual Payment Date (DD/MM/YYYY)',
    'Linked Expense ID',
    'Linked Delivery ID',
    'Notes',
  ];

  const sorted = [...futureExpenses].sort((a, b) =>
    a.expectedPaymentDate.localeCompare(b.expectedPaymentDate)
  );

  const rows = sorted.map((fe) => [
    escapeCsvCell(fe.id),
    escapeCsvCell(fe.description),
    escapeCsvCell(centavosToDecimalString(fe.expectedAmountCentavos)),
    escapeCsvCell(formatDisplayDate(fe.expectedPaymentDate)),
    escapeCsvCell(fe.category),
    escapeCsvCell(fe.status),
    escapeCsvCell(
      fe.actualAmountCentavos ? centavosToDecimalString(fe.actualAmountCentavos) : ''
    ),
    escapeCsvCell(fe.actualPaymentDate ? formatDisplayDate(fe.actualPaymentDate) : ''),
    escapeCsvCell(fe.linkedExpenseId ?? ''),
    escapeCsvCell(fe.linkedDeliveryId ?? ''),
    escapeCsvCell(fe.notes),
  ]);

  return [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.join(','))].join('\r\n');
}

export function createBackupPayload(params: {
  transactions: TransactionRecord[];
  deliveries: DeliveryRecord[];
  futureExpenses?: FutureExpenseRecord[];
  categories: CategoryItem[];
  preferences: AppPreferences;
}): AppBackupPayload {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    transactions: params.transactions,
    deliveries: params.deliveries,
    futureExpenses: params.futureExpenses ?? [],
    categories: params.categories,
    preferences: params.preferences,
  };
}

function isValidDeliveryStatus(s: unknown): s is DeliveryStatus {
  return typeof s === 'string' && (DELIVERY_STATUSES as string[]).includes(s);
}

export function parseAndValidateBackupJson(jsonText: string): AppBackupPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('Invalid JSON file. Please select a valid PesoLedger backup file.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Backup file is malformed.');
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.version !== 1) {
    throw new Error('Unsupported backup version.');
  }

  if (!Array.isArray(obj.transactions) || !Array.isArray(obj.deliveries)) {
    throw new Error('Backup is missing transactions or deliveries lists.');
  }

  const seenTxIds = new Set<string>();
  const transactions: TransactionRecord[] = [];
  for (const rawTx of obj.transactions) {
    if (!rawTx || typeof rawTx !== 'object') continue;
    const t = rawTx as Record<string, unknown>;
    if (
      typeof t.id !== 'string' ||
      !t.id ||
      seenTxIds.has(t.id) ||
      (t.type !== 'income' && t.type !== 'expense') ||
      typeof t.description !== 'string' ||
      typeof t.amountCentavos !== 'number' ||
      !Number.isSafeInteger(t.amountCentavos) ||
      t.amountCentavos <= 0 ||
      typeof t.date !== 'string' ||
      !isValidISODate(t.date) ||
      typeof t.category !== 'string'
    ) {
      continue;
    }
    seenTxIds.add(t.id);
    transactions.push({
      id: t.id,
      type: t.type,
      description: t.description.trim() || 'Untitled',
      amountCentavos: t.amountCentavos,
      date: t.date,
      category: t.category.trim() || 'Other',
      notes: typeof t.notes === 'string' ? t.notes : '',
      linkedDeliveryId:
        typeof t.linkedDeliveryId === 'string' && t.linkedDeliveryId
          ? t.linkedDeliveryId
          : undefined,
      linkedFutureExpenseId:
        typeof t.linkedFutureExpenseId === 'string' && t.linkedFutureExpenseId
          ? t.linkedFutureExpenseId
          : undefined,
      createdAt: typeof t.createdAt === 'string' ? t.createdAt : new Date().toISOString(),
      updatedAt: typeof t.updatedAt === 'string' ? t.updatedAt : new Date().toISOString(),
    });
  }

  const seenFutureIds = new Set<string>();
  const futureExpenses: FutureExpenseRecord[] = [];
  if (Array.isArray(obj.futureExpenses)) {
    for (const rawFe of obj.futureExpenses) {
      if (!rawFe || typeof rawFe !== 'object') continue;
      const fe = rawFe as Record<string, unknown>;
      const statusValid: FutureExpenseStoredStatus | null =
        fe.status === 'Pending' || fe.status === 'Paid' || fe.status === 'Cancelled'
          ? fe.status
          : null;
      if (
        typeof fe.id !== 'string' ||
        !fe.id ||
        seenFutureIds.has(fe.id) ||
        typeof fe.description !== 'string' ||
        typeof fe.expectedAmountCentavos !== 'number' ||
        !Number.isSafeInteger(fe.expectedAmountCentavos) ||
        fe.expectedAmountCentavos <= 0 ||
        typeof fe.expectedPaymentDate !== 'string' ||
        !isValidISODate(fe.expectedPaymentDate) ||
        typeof fe.category !== 'string' ||
        !statusValid
      ) {
        continue;
      }
      seenFutureIds.add(fe.id);
      const linkedExpenseId =
        typeof fe.linkedExpenseId === 'string' && seenTxIds.has(fe.linkedExpenseId)
          ? fe.linkedExpenseId
          : undefined;
      futureExpenses.push({
        id: fe.id,
        description: fe.description.trim() || 'Upcoming Expense',
        expectedAmountCentavos: fe.expectedAmountCentavos,
        expectedPaymentDate: fe.expectedPaymentDate,
        category: fe.category.trim() || 'Other',
        notes: typeof fe.notes === 'string' ? fe.notes : '',
        status: statusValid,
        actualAmountCentavos:
          typeof fe.actualAmountCentavos === 'number' &&
          Number.isSafeInteger(fe.actualAmountCentavos) &&
          fe.actualAmountCentavos > 0
            ? fe.actualAmountCentavos
            : undefined,
        actualPaymentDate:
          typeof fe.actualPaymentDate === 'string' && isValidISODate(fe.actualPaymentDate)
            ? fe.actualPaymentDate
            : undefined,
        linkedExpenseId,
        linkedDeliveryId:
          typeof fe.linkedDeliveryId === 'string' && fe.linkedDeliveryId
            ? fe.linkedDeliveryId
            : undefined,
        createdAt: typeof fe.createdAt === 'string' ? fe.createdAt : new Date().toISOString(),
        updatedAt: typeof fe.updatedAt === 'string' ? fe.updatedAt : new Date().toISOString(),
      });
    }
  }

  const seenDeliveryIds = new Set<string>();
  const deliveries: DeliveryRecord[] = [];
  for (const rawDel of obj.deliveries) {
    if (!rawDel || typeof rawDel !== 'object') continue;
    const d = rawDel as Record<string, unknown>;
    if (
      typeof d.id !== 'string' ||
      !d.id ||
      seenDeliveryIds.has(d.id) ||
      typeof d.itemName !== 'string' ||
      typeof d.amountCentavos !== 'number' ||
      !Number.isSafeInteger(d.amountCentavos) ||
      d.amountCentavos <= 0 ||
      typeof d.orderDate !== 'string' ||
      !isValidISODate(d.orderDate) ||
      typeof d.expectedDeliveryDate !== 'string' ||
      !isValidISODate(d.expectedDeliveryDate) ||
      !isValidDeliveryStatus(d.status)
    ) {
      continue;
    }
    seenDeliveryIds.add(d.id);
    const linkedExpenseId =
      typeof d.linkedExpenseId === 'string' && seenTxIds.has(d.linkedExpenseId)
        ? d.linkedExpenseId
        : undefined;
    const linkedFutureExpenseId =
      typeof d.linkedFutureExpenseId === 'string' && seenFutureIds.has(d.linkedFutureExpenseId)
        ? d.linkedFutureExpenseId
        : undefined;
    const expenseLinkMode: DeliveryExpenseLinkMode =
      d.expenseLinkMode === 'future' && linkedFutureExpenseId
        ? 'future'
        : d.expenseLinkMode === 'actual' && linkedExpenseId
        ? 'actual'
        : linkedExpenseId
        ? 'actual'
        : 'none';
    deliveries.push({
      id: d.id,
      itemName: d.itemName.trim() || 'Shopee Item',
      amountCentavos: d.amountCentavos,
      orderDate: d.orderDate,
      expectedDeliveryDate: d.expectedDeliveryDate,
      actualDeliveryDate:
        typeof d.actualDeliveryDate === 'string' && isValidISODate(d.actualDeliveryDate)
          ? d.actualDeliveryDate
          : undefined,
      status: d.status,
      trackingNumber: typeof d.trackingNumber === 'string' ? d.trackingNumber : undefined,
      notes: typeof d.notes === 'string' ? d.notes : '',
      linkToExpense: Boolean(linkedExpenseId),
      expenseLinkMode,
      linkedExpenseId,
      linkedFutureExpenseId,
      provider: typeof d.provider === 'string' ? d.provider : 'manual',
      createdAt: typeof d.createdAt === 'string' ? d.createdAt : new Date().toISOString(),
      updatedAt: typeof d.updatedAt === 'string' ? d.updatedAt : new Date().toISOString(),
    });
  }

  const categories: CategoryItem[] = [];
  const seenCatKeys = new Set<string>();
  if (Array.isArray(obj.categories)) {
    for (const rawCat of obj.categories) {
      if (!rawCat || typeof rawCat !== 'object') continue;
      const c = rawCat as Record<string, unknown>;
      if (
        typeof c.id !== 'string' ||
        typeof c.name !== 'string' ||
        (c.type !== 'expense' && c.type !== 'income')
      ) {
        continue;
      }
      const key = `${c.type}:${c.name.trim().toLowerCase()}`;
      if (seenCatKeys.has(key)) continue;
      seenCatKeys.add(key);
      categories.push({
        id: c.id,
        name: c.name.trim(),
        type: c.type,
        isDefault: Boolean(c.isDefault),
      });
    }
  }

  const rawPrefs = (obj.preferences && typeof obj.preferences === 'object'
    ? obj.preferences
    : {}) as Record<string, unknown>;

  const preferences: AppPreferences = {
    theme: rawPrefs.theme === 'dark' ? 'dark' : 'light',
    monthlyBudgetCentavos:
      typeof rawPrefs.monthlyBudgetCentavos === 'number' &&
      Number.isSafeInteger(rawPrefs.monthlyBudgetCentavos) &&
      rawPrefs.monthlyBudgetCentavos > 0
        ? rawPrefs.monthlyBudgetCentavos
        : null,
  };

  return {
    version: 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    transactions,
    deliveries,
    futureExpenses,
    categories,
    preferences,
  };
}

export function mergeBackupData(
  current: {
    transactions: TransactionRecord[];
    deliveries: DeliveryRecord[];
    futureExpenses?: FutureExpenseRecord[];
    categories: CategoryItem[];
  },
  incoming: AppBackupPayload
): {
  transactions: TransactionRecord[];
  deliveries: DeliveryRecord[];
  futureExpenses: FutureExpenseRecord[];
  categories: CategoryItem[];
  addedTransactions: number;
  addedDeliveries: number;
  addedFutureExpenses: number;
} {
  const txMap = new Map<string, TransactionRecord>();
  for (const t of current.transactions) txMap.set(t.id, t);
  let addedTransactions = 0;
  for (const t of incoming.transactions) {
    if (!txMap.has(t.id)) {
      txMap.set(t.id, t);
      addedTransactions += 1;
    }
  }

  const delMap = new Map<string, DeliveryRecord>();
  for (const d of current.deliveries) delMap.set(d.id, d);
  let addedDeliveries = 0;
  for (const d of incoming.deliveries) {
    if (!delMap.has(d.id)) {
      delMap.set(d.id, d);
      addedDeliveries += 1;
    }
  }

  const feMap = new Map<string, FutureExpenseRecord>();
  for (const f of current.futureExpenses ?? []) feMap.set(f.id, f);
  let addedFutureExpenses = 0;
  for (const f of incoming.futureExpenses ?? []) {
    if (!feMap.has(f.id)) {
      feMap.set(f.id, f);
      addedFutureExpenses += 1;
    }
  }

  const catMap = new Map<string, CategoryItem>();
  for (const c of current.categories) {
    catMap.set(`${c.type}:${c.name.toLowerCase()}`, c);
  }
  for (const c of incoming.categories) {
    const key = `${c.type}:${c.name.toLowerCase()}`;
    if (!catMap.has(key)) {
      catMap.set(key, c);
    }
  }

  return {
    transactions: Array.from(txMap.values()),
    deliveries: Array.from(delMap.values()),
    futureExpenses: Array.from(feMap.values()),
    categories: Array.from(catMap.values()),
    addedTransactions,
    addedDeliveries,
    addedFutureExpenses,
  };
}
