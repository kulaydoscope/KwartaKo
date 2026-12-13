import test from 'node:test';
import assert from 'node:assert/strict';

import {
  formatDisplayDate,
  getManilaMonthRange,
  getManilaTodayISO,
  getManilaWeekRange,
  getPreviousMonthRange,
  resolveDateRange,
} from './manilaDate';
import {
  calculateFinancialSummary,
  calculateMonthlyReport,
  evaluateBudgetStatus,
  formatCentavos,
  parsePesoToCentavos,
} from './financeMath';
import {
  buildLinkedExpenseFromDelivery,
  filterAndSortDeliveries,
  getDeliveryArrivalIndicator,
  isDeliveryOverdue,
} from './deliveryLogic';
import {
  createBackupPayload,
  exportDeliveriesToCsv,
  exportTransactionsToCsv,
  mergeBackupData,
  parseAndValidateBackupJson,
} from './exportImport';
import type { DeliveryRecord, TransactionRecord } from '../types/finance';

test('parsePesoToCentavos avoids floating-point precision errors and rejects invalid values', () => {
  assert.equal(parsePesoToCentavos('0.10'), 10);
  assert.equal(parsePesoToCentavos('1,234.56'), 123456);
  assert.equal(parsePesoToCentavos('₱500'), 50000);
  assert.equal(parsePesoToCentavos('19.99'), 1999);
  // Classic float trap: 19.99 * 100 in IEEE 754 is 1998.9999999999998
  assert.equal(parsePesoToCentavos(19.99), 1999);

  assert.equal(parsePesoToCentavos('-50'), null);
  assert.equal(parsePesoToCentavos('0'), null);
  assert.equal(parsePesoToCentavos('0.00'), null);
  assert.equal(parsePesoToCentavos('12.345'), null);
  assert.equal(parsePesoToCentavos('abc'), null);
  assert.equal(parsePesoToCentavos(''), null);
});

test('formatCentavos formats Philippine Peso accurately', () => {
  assert.equal(formatCentavos(123456), '₱1,234.56');
  assert.equal(formatCentavos(-5025), '-₱50.25');
  assert.equal(formatCentavos(5025, { showSign: true }), '+₱50.25');
  assert.equal(formatCentavos(0), '₱0.00');
});

test('Manila date formatting and range calculation respect Asia/Manila and DD/MM/YYYY', () => {
  // 2026-12-13T17:30:00Z is 2026-12-14T01:30:00+08:00 in Manila
  const utcEvening = new Date('2026-12-13T17:30:00Z');
  assert.equal(getManilaTodayISO(utcEvening), '2026-12-14');
  assert.equal(formatDisplayDate('2026-12-13'), '13/12/2026');

  // 2026-12-13 is a Sunday; Mon-Sun week is Dec 7 to Dec 13
  assert.deepEqual(getManilaWeekRange('2026-12-13'), {
    start: '2026-12-07',
    end: '2026-12-13',
  });
  assert.deepEqual(getManilaMonthRange('2026-12-13'), {
    start: '2026-12-01',
    end: '2026-12-31',
  });
  assert.deepEqual(getPreviousMonthRange('2026-01-15'), {
    start: '2025-12-01',
    end: '2025-12-31',
  });
});

test('calculateFinancialSummary separates income and expenses and obeys transaction dates', () => {
  const today = '2026-12-13';
  const txs: TransactionRecord[] = [
    {
      id: 'i1',
      type: 'income',
      description: 'Salary 1',
      amountCentavos: 2500000,
      date: '2026-12-01',
      category: 'Monthly Salary',
      notes: '',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    },
    {
      id: 'i2',
      type: 'income',
      description: 'Freelance',
      amountCentavos: 550050,
      date: '2026-12-10',
      category: 'Freelance Income',
      notes: '',
      createdAt: '2026-12-10T00:00:00Z',
      updatedAt: '2026-12-10T00:00:00Z',
    },
    {
      id: 'e1',
      type: 'expense',
      description: 'Lunch',
      amountCentavos: 18550,
      date: '2026-12-13',
      category: 'Food & Dining',
      notes: '',
      createdAt: '2026-12-13T00:00:00Z',
      updatedAt: '2026-12-13T00:00:00Z',
    },
    {
      id: 'e2',
      type: 'expense',
      description: 'Groceries',
      amountCentavos: 120025,
      date: '2026-12-08',
      category: 'Groceries',
      notes: '',
      createdAt: '2026-12-08T00:00:00Z',
      updatedAt: '2026-12-08T00:00:00Z',
    },
    {
      id: 'e3',
      type: 'expense',
      description: 'November Bill',
      amountCentavos: 300000,
      date: '2026-11-25',
      category: 'Bills & Utilities',
      notes: 'Should NOT appear in December totals',
      createdAt: '2026-12-13T00:00:00Z',
      updatedAt: '2026-12-13T00:00:00Z',
    },
  ];

  const decRange = resolveDateRange('month', today);
  const summary = calculateFinancialSummary(txs, decRange, today);

  assert.equal(summary.totalIncomeCentavos, 3050050);
  assert.equal(summary.totalExpenseCentavos, 138575);
  assert.equal(summary.remainingBalanceCentavos, 3050050 - 138575);
  assert.equal(summary.dailyExpenseCentavos, 18550);
  assert.equal(summary.weeklyExpenseCentavos, 138575);
  assert.equal(summary.monthlyExpenseCentavos, 138575);
  assert.equal(summary.transactionCount, 4);

  const prevRange = resolveDateRange('prev_month', today);
  const prevSummary = calculateFinancialSummary(txs, prevRange, today);
  assert.equal(prevSummary.totalExpenseCentavos, 300000);
  assert.equal(prevSummary.totalIncomeCentavos, 0);
});

test('calculateMonthlyReport and evaluateBudgetStatus compute comparisons and warnings', () => {
  const txs: TransactionRecord[] = [
    {
      id: 'p1',
      type: 'expense',
      description: 'Nov Rent',
      amountCentavos: 1000000,
      date: '2026-11-10',
      category: 'Bills & Utilities',
      notes: '',
      createdAt: '2026-11-10T00:00:00Z',
      updatedAt: '2026-11-10T00:00:00Z',
    },
    {
      id: 'c1',
      type: 'expense',
      description: 'Dec Rent',
      amountCentavos: 1200000,
      date: '2026-12-05',
      category: 'Bills & Utilities',
      notes: '',
      createdAt: '2026-12-05T00:00:00Z',
      updatedAt: '2026-12-05T00:00:00Z',
    },
  ];

  const report = calculateMonthlyReport(txs, '2026-12-13');
  assert.equal(report.totalExpenseCentavos, 1200000);
  assert.equal(report.previousMonthExpenseCentavos, 1000000);
  assert.equal(report.expenseChangePercent, 20);
  assert.equal(report.highestSpendingCategory?.category, 'Bills & Utilities');

  assert.equal(evaluateBudgetStatus(1500000, 1200000)?.level, 'approaching');
  assert.equal(evaluateBudgetStatus(1000000, 1200000)?.level, 'exceeded');
  assert.equal(evaluateBudgetStatus(2000000, 1200000)?.level, 'healthy');
});

test('delivery arrival indicators, overdue detection, and linked expense builder work accurately', () => {
  const today = '2026-12-13';
  const baseDelivery: DeliveryRecord = {
    id: 'del-1',
    itemName: 'Phone Case',
    amountCentavos: 25000,
    orderDate: '2026-12-10',
    expectedDeliveryDate: '2026-12-13',
    status: 'Out for Delivery',
    trackingNumber: 'SPXPH123456',
    notes: 'COD paid',
    linkToExpense: true,
    linkedExpenseId: 'exp-1',
    provider: 'manual',
    createdAt: '2026-12-10T00:00:00Z',
    updatedAt: '2026-12-10T00:00:00Z',
  };

  assert.equal(getDeliveryArrivalIndicator(baseDelivery, today), 'Arriving Today');
  assert.equal(
    getDeliveryArrivalIndicator({ ...baseDelivery, expectedDeliveryDate: '2026-12-14' }, today),
    'Arriving Tomorrow'
  );
  assert.equal(
    getDeliveryArrivalIndicator({ ...baseDelivery, expectedDeliveryDate: '2026-12-16' }, today),
    'Arriving Soon'
  );
  assert.equal(
    getDeliveryArrivalIndicator({ ...baseDelivery, expectedDeliveryDate: '2026-12-12' }, today),
    'Delayed'
  );
  assert.equal(
    isDeliveryOverdue({ status: 'In Transit', expectedDeliveryDate: '2026-12-12' }, today),
    true
  );
  assert.equal(
    isDeliveryOverdue({ status: 'Delivered', expectedDeliveryDate: '2026-12-12' }, today),
    false
  );

  const sorted = filterAndSortDeliveries(
    [
      { ...baseDelivery, id: 'd2', expectedDeliveryDate: '2026-12-18' },
      { ...baseDelivery, id: 'd1', expectedDeliveryDate: '2026-12-12' },
    ],
    { todayIso: today, sortOrder: 'expected_asc' }
  );
  assert.deepEqual(
    sorted.map((d) => d.id),
    ['d1', 'd2']
  );

  const linkedExpense = buildLinkedExpenseFromDelivery(baseDelivery, 'exp-1');
  assert.equal(linkedExpense.id, 'exp-1');
  assert.equal(linkedExpense.amountCentavos, 25000);
  assert.equal(linkedExpense.date, '2026-12-10');
  assert.equal(linkedExpense.linkedDeliveryId, 'del-1');
});

test('CSV export and JSON backup export/import preserve records without duplication', () => {
  const txs: TransactionRecord[] = [
    {
      id: 'tx-1',
      type: 'expense',
      description: 'Coffee, Iced',
      amountCentavos: 14500,
      date: '2026-12-13',
      category: 'Food & Dining',
      notes: 'Oat milk',
      createdAt: '2026-12-13T00:00:00Z',
      updatedAt: '2026-12-13T00:00:00Z',
    },
  ];
  const dels: DeliveryRecord[] = [
    {
      id: 'del-1',
      itemName: 'Gym Equipment',
      amountCentavos: 85000,
      orderDate: '2026-12-11',
      expectedDeliveryDate: '2026-12-15',
      status: 'Shipped',
      notes: '',
      linkToExpense: false,
      provider: 'manual',
      createdAt: '2026-12-11T00:00:00Z',
      updatedAt: '2026-12-11T00:00:00Z',
    },
  ];

  const txCsv = exportTransactionsToCsv(txs);
  assert.match(txCsv, /13\/12\/2026/);
  assert.match(txCsv, /"Coffee, Iced"/);
  assert.match(txCsv, /145\.00/);

  const delCsv = exportDeliveriesToCsv(dels);
  assert.match(delCsv, /Gym Equipment/);
  assert.match(delCsv, /850\.00/);

  const backupJson = JSON.stringify(
    createBackupPayload({
      transactions: txs,
      deliveries: dels,
      categories: [],
      preferences: { theme: 'dark', monthlyBudgetCentavos: 2000000 },
    })
  );
  const parsed = parseAndValidateBackupJson(backupJson);
  assert.equal(parsed.transactions.length, 1);
  assert.equal(parsed.deliveries.length, 1);
  assert.equal(parsed.preferences.theme, 'dark');

  const merged = mergeBackupData(
    { transactions: txs, deliveries: dels, categories: [] },
    parsed
  );
  assert.equal(merged.addedTransactions, 0);
  assert.equal(merged.addedDeliveries, 0);
  assert.equal(merged.transactions.length, 1);
});

import {
  evaluateExpression,
  normalizeResultForPesoInput,
  toggleLastOperandSign,
} from './calculatorEngine';
import {
  getFutureExpenseDisplayStatus,
  getFutureExpenseUrgency,
} from './futureExpenseLogic';
import type { FutureExpenseRecord } from '../types/finance';

test('calculatorEngine handles operator precedence, decimals without float drift, %, +/-, and division by zero', () => {
  assert.deepEqual(evaluateExpression('0.1+0.2'), { ok: true, value: '0.3' });
  assert.deepEqual(evaluateExpression('10+5*2'), { ok: true, value: '20' });
  assert.deepEqual(evaluateExpression('200*15%'), { ok: true, value: '30' });
  assert.deepEqual(evaluateExpression('1500-250.50'), { ok: true, value: '1249.5' });
  assert.deepEqual(evaluateExpression('-50+120'), { ok: true, value: '70' });
  assert.equal(evaluateExpression('10/0').ok, false);
  assert.equal(evaluateExpression('10+').ok, false);
  assert.equal(toggleLastOperandSign('100+25'), '100+-25');
  assert.equal(toggleLastOperandSign('100+-25'), '100+25');
  assert.equal(normalizeResultForPesoInput('1249.5'), '1249.50');
  assert.equal(normalizeResultForPesoInput('-10'), null);
});

test('future expenses statuses, urgency indicators, and projected balances follow strict accounting rules', () => {
  const today = '2026-12-13';
  const txs: TransactionRecord[] = [
    {
      id: 'inc-1',
      type: 'income',
      description: 'Salary',
      amountCentavos: 2000000, // ₱20,000
      date: '2026-12-01',
      category: 'Monthly Salary',
      notes: '',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    },
    {
      id: 'exp-1',
      type: 'expense',
      description: 'Groceries',
      amountCentavos: 500000, // ₱5,000
      date: '2026-12-05',
      category: 'Groceries',
      notes: '',
      createdAt: '2026-12-05T00:00:00Z',
      updatedAt: '2026-12-05T00:00:00Z',
    },
  ];

  const futureList: FutureExpenseRecord[] = [
    {
      id: 'fe-1',
      description: 'Electricity Bill',
      expectedAmountCentavos: 150000, // ₱1,500 (Due Today)
      expectedPaymentDate: '2026-12-13',
      category: 'Bills & Utilities',
      notes: '',
      status: 'Pending',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    },
    {
      id: 'fe-2',
      description: 'Internet Bill',
      expectedAmountCentavos: 250000, // ₱2,500 (Upcoming this month)
      expectedPaymentDate: '2026-12-20',
      category: 'Bills & Utilities',
      notes: '',
      status: 'Pending',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    },
    {
      id: 'fe-3',
      description: 'Overdue Loan',
      expectedAmountCentavos: 200000, // ₱2,000 (Overdue from Nov, unpaid!)
      expectedPaymentDate: '2026-11-30',
      category: 'Other',
      notes: '',
      status: 'Pending',
      createdAt: '2026-11-25T00:00:00Z',
      updatedAt: '2026-11-25T00:00:00Z',
    },
    {
      id: 'fe-paid',
      description: 'Already Paid Sub',
      expectedAmountCentavos: 29900,
      expectedPaymentDate: '2026-12-10',
      category: 'Subscriptions',
      notes: '',
      status: 'Paid',
      actualAmountCentavos: 29900,
      actualPaymentDate: '2026-12-10',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-10T00:00:00Z',
    },
    {
      id: 'fe-cancelled',
      description: 'Cancelled Gym',
      expectedAmountCentavos: 100000,
      expectedPaymentDate: '2026-12-18',
      category: 'Personal Care',
      notes: '',
      status: 'Cancelled',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-02T00:00:00Z',
    },
  ];

  assert.equal(getFutureExpenseDisplayStatus(futureList[0], today), 'Due Today');
  assert.equal(getFutureExpenseDisplayStatus(futureList[1], today), 'Upcoming');
  assert.equal(getFutureExpenseDisplayStatus(futureList[2], today), 'Overdue');
  assert.equal(getFutureExpenseDisplayStatus(futureList[3], today), 'Paid');
  assert.equal(getFutureExpenseDisplayStatus(futureList[4], today), 'Cancelled');
  assert.equal(getFutureExpenseUrgency(futureList[1], today), 'Due This Month');

  const decRange = resolveDateRange('month', today);
  const summary = calculateFinancialSummary(txs, decRange, today, futureList);

  // Total Income: 20,000; Actual Expenses: 5,000; Actual Remaining: 15,000
  // Unpaid Future: 1,500 + 2,500 + 2,000 = 6,000 (excludes Paid & Cancelled!)
  // Projected Remaining: 15,000 - 6,000 = 9,000
  assert.equal(summary.totalIncomeCentavos, 2000000);
  assert.equal(summary.totalExpenseCentavos, 500000);
  assert.equal(summary.remainingBalanceCentavos, 1500000);
  assert.equal(summary.unpaidFutureExpenseCentavos, 600000);
  assert.equal(summary.projectedRemainingBalanceCentavos, 900000);

  // Historical November report MUST NOT count future expenses as actual expenses
  const novReport = calculateMonthlyReport(txs, '2026-11-01', futureList, today);
  assert.equal(novReport.isHistoricalMonth, true);
  assert.equal(novReport.totalExpenseCentavos, 0);
  assert.equal(novReport.unpaidFutureExpenseCentavos, 0);
});
