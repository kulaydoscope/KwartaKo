export type TransactionType = 'income' | 'expense';

export interface TransactionRecord {
  id: string;
  type: TransactionType;
  description: string;
  amountCentavos: number;
  /** Canonical calendar date in Asia/Manila: YYYY-MM-DD */
  date: string;
  category: string;
  notes: string;
  linkedDeliveryId?: string;
  linkedFutureExpenseId?: string;
  createdAt: string;
  updatedAt: string;
}

export type FutureExpenseStoredStatus = 'Pending' | 'Paid' | 'Cancelled';

export type FutureExpenseDisplayStatus =
  | 'Upcoming'
  | 'Due Today'
  | 'Overdue'
  | 'Paid'
  | 'Cancelled';

export interface FutureExpenseRecord {
  id: string;
  description: string;
  expectedAmountCentavos: number;
  /** Canonical calendar date in Asia/Manila: YYYY-MM-DD */
  expectedPaymentDate: string;
  category: string;
  notes: string;
  status: FutureExpenseStoredStatus;
  actualAmountCentavos?: number;
  /** Canonical calendar date in Asia/Manila: YYYY-MM-DD */
  actualPaymentDate?: string;
  linkedExpenseId?: string;
  linkedDeliveryId?: string;
  createdAt: string;
  updatedAt: string;
}

export type DeliveryStatus =
  | 'Ordered'
  | 'To Ship'
  | 'Shipped'
  | 'In Transit'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Cancelled';

export type ArrivalIndicator =
  | 'Arriving Today'
  | 'Arriving Tomorrow'
  | 'Arriving Soon'
  | 'Delayed'
  | 'Delivered'
  | 'Cancelled'
  | 'On Schedule';

export type DeliveryExpenseLinkMode = 'none' | 'actual' | 'future';

export interface DeliveryRecord {
  id: string;
  itemName: string;
  amountCentavos: number;
  /** YYYY-MM-DD in Asia/Manila */
  orderDate: string;
  /** YYYY-MM-DD in Asia/Manila */
  expectedDeliveryDate: string;
  /** YYYY-MM-DD in Asia/Manila */
  actualDeliveryDate?: string;
  status: DeliveryStatus;
  trackingNumber?: string;
  notes: string;
  linkToExpense: boolean;
  expenseLinkMode?: DeliveryExpenseLinkMode;
  linkedExpenseId?: string;
  linkedFutureExpenseId?: string;
  provider: 'manual' | string;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryItem {
  id: string;
  name: string;
  type: TransactionType;
  isDefault: boolean;
}

export type ThemeMode = 'light' | 'dark' | 'black';

export type DateFilterPreset = 'today' | 'week' | 'month' | 'prev_month' | 'custom';

export interface DateRange {
  start: string;
  end: string;
}

export interface AppPreferences {
  theme: ThemeMode;
  monthlyBudgetCentavos: number | null;
}

export type NavSection =
  | 'dashboard'
  | 'income'
  | 'expenses'
  | 'future-expenses'
  | 'transactions'
  | 'deliveries'
  | 'reports'
  | 'settings';

export interface AppBackupPayload {
  version: 1;
  exportedAt: string;
  transactions: TransactionRecord[];
  deliveries: DeliveryRecord[];
  futureExpenses?: FutureExpenseRecord[];
  categories: CategoryItem[];
  preferences: AppPreferences;
}

export const DEFAULT_EXPENSE_CATEGORIES: string[] = [
  'Food & Dining',
  'Transportation',
  'Shopping',
  'Bills & Utilities',
  'Health & Medical',
  'Personal Care',
  'Entertainment',
  'Education',
  'Subscriptions',
  'Groceries',
  'Other',
];

export const DEFAULT_INCOME_CATEGORIES: string[] = [
  'Monthly Salary',
  'Allowance',
  'Freelance Income',
  'Bonus',
  'Other Income',
];

export const DELIVERY_STATUSES: DeliveryStatus[] = [
  'Ordered',
  'To Ship',
  'Shipped',
  'In Transit',
  'Out for Delivery',
  'Delivered',
  'Cancelled',
];
