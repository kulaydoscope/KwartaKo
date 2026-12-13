import type {
  AppPreferences,
  CategoryItem,
  DeliveryRecord,
  FutureExpenseRecord,
  ThemeMode,
  TransactionRecord,
} from '../types/finance';
import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
} from '../types/finance';

const DB_NAME = 'peso_ledger_db';
const DB_VERSION = 2;
export const THEME_STORAGE_KEY = 'peso_ledger_theme';

const STORES = {
  transactions: 'transactions',
  deliveries: 'deliveries',
  futureExpenses: 'futureExpenses',
  categories: 'categories',
  preferences: 'preferences',
} as const;

export interface LoadedAppData {
  transactions: TransactionRecord[];
  deliveries: DeliveryRecord[];
  futureExpenses: FutureExpenseRecord[];
  categories: CategoryItem[];
  preferences: AppPreferences;
}

export function buildDefaultCategories(): CategoryItem[] {
  const expenseCats: CategoryItem[] = DEFAULT_EXPENSE_CATEGORIES.map((name, idx) => ({
    id: `default-exp-${idx}`,
    name,
    type: 'expense',
    isDefault: true,
  }));
  const incomeCats: CategoryItem[] = DEFAULT_INCOME_CATEGORIES.map((name, idx) => ({
    id: `default-inc-${idx}`,
    name,
    type: 'income',
    isDefault: true,
  }));
  return [...expenseCats, ...incomeCats];
}

export function readCachedTheme(): ThemeMode {
  try {
    const val = localStorage.getItem(THEME_STORAGE_KEY);
    if (val === 'dark' || val === 'black' || val === 'light') return val;
  } catch {
    // Ignore
  }
  return 'light';
}

export function applyThemeToDom(theme: ThemeMode): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage quota errors
  }
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.classList.remove('dark', 'black');
    if (theme === 'dark') {
      root.classList.add('dark');
    } else if (theme === 'black') {
      root.classList.add('dark', 'black');
    }
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORES.transactions)) {
        const txStore = db.createObjectStore(STORES.transactions, { keyPath: 'id' });
        txStore.createIndex('date', 'date', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.deliveries)) {
        const delStore = db.createObjectStore(STORES.deliveries, { keyPath: 'id' });
        delStore.createIndex('expectedDeliveryDate', 'expectedDeliveryDate', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.futureExpenses)) {
        const feStore = db.createObjectStore(STORES.futureExpenses, { keyPath: 'id' });
        feStore.createIndex('expectedPaymentDate', 'expectedPaymentDate', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.categories)) {
        db.createObjectStore(STORES.categories, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.preferences)) {
        db.createObjectStore(STORES.preferences, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

function getAllFromStore<T>(db: IDBDatabase, storeName: string): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(req.error);
  });
}

function replaceStoreContents<T>(
  db: IDBDatabase,
  storeName: string,
  items: T[]
): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    store.clear();
    for (const item of items) {
      store.put(item);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

interface PrefRecord {
  key: string;
  value: unknown;
}

const FALLBACK_KEY = 'peso_ledger_fallback_v1';

function loadFallbackLocalStorage(): LoadedAppData {
  const defaultTheme = readCachedTheme();
  try {
    const raw = localStorage.getItem(FALLBACK_KEY);
    if (!raw) {
      return {
        transactions: [],
        deliveries: [],
        futureExpenses: [],
        categories: buildDefaultCategories(),
        preferences: { theme: defaultTheme, monthlyBudgetCentavos: null },
      };
    }
    const parsed = JSON.parse(raw) as Partial<LoadedAppData>;
    return {
      transactions: parsed.transactions ?? [],
      deliveries: parsed.deliveries ?? [],
      futureExpenses: parsed.futureExpenses ?? [],
      categories:
        parsed.categories && parsed.categories.length > 0
          ? parsed.categories
          : buildDefaultCategories(),
      preferences: {
        theme: parsed.preferences?.theme ?? defaultTheme,
        monthlyBudgetCentavos: parsed.preferences?.monthlyBudgetCentavos ?? null,
      },
    };
  } catch {
    return {
      transactions: [],
      deliveries: [],
      futureExpenses: [],
      categories: buildDefaultCategories(),
      preferences: { theme: defaultTheme, monthlyBudgetCentavos: null },
    };
  }
}

function saveFallbackLocalStorage(data: LoadedAppData): void {
  try {
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(data));
  } catch {
    // Ignore
  }
}

/**
 * Repository abstraction allowing future swap to cloud/REST/Firebase sync
 * while guaranteeing persistent IndexedDB storage locally.
 */
export class FinanceStorageRepository {
  async loadAll(): Promise<LoadedAppData> {
    try {
      const db = await openDatabase();
      const [transactions, deliveries, futureExpenses, rawCategories, prefRecords] =
        await Promise.all([
          getAllFromStore<TransactionRecord>(db, STORES.transactions),
          getAllFromStore<DeliveryRecord>(db, STORES.deliveries),
          getAllFromStore<FutureExpenseRecord>(db, STORES.futureExpenses),
          getAllFromStore<CategoryItem>(db, STORES.categories),
          getAllFromStore<PrefRecord>(db, STORES.preferences),
        ]);

      let categories = rawCategories;
      if (categories.length === 0) {
        categories = buildDefaultCategories();
        await replaceStoreContents(db, STORES.categories, categories);
      }

      const prefMap = new Map(prefRecords.map((p) => [p.key, p.value]));
      const storedTheme = prefMap.get('theme');
      const theme: ThemeMode =
        storedTheme === 'dark' || storedTheme === 'black' || storedTheme === 'light'
          ? storedTheme
          : readCachedTheme();
      const budgetRaw = prefMap.get('monthlyBudgetCentavos');
      const monthlyBudgetCentavos =
        typeof budgetRaw === 'number' && Number.isSafeInteger(budgetRaw) && budgetRaw > 0
          ? budgetRaw
          : null;

      db.close();
      return {
        transactions,
        deliveries,
        futureExpenses,
        categories,
        preferences: { theme, monthlyBudgetCentavos },
      };
    } catch {
      return loadFallbackLocalStorage();
    }
  }

  async saveTransactions(transactions: TransactionRecord[]): Promise<void> {
    try {
      const db = await openDatabase();
      await replaceStoreContents(db, STORES.transactions, transactions);
      db.close();
    } catch {
      const current = loadFallbackLocalStorage();
      saveFallbackLocalStorage({ ...current, transactions });
    }
  }

  async saveDeliveries(deliveries: DeliveryRecord[]): Promise<void> {
    try {
      const db = await openDatabase();
      await replaceStoreContents(db, STORES.deliveries, deliveries);
      db.close();
    } catch {
      const current = loadFallbackLocalStorage();
      saveFallbackLocalStorage({ ...current, deliveries });
    }
  }

  async saveFutureExpenses(futureExpenses: FutureExpenseRecord[]): Promise<void> {
    try {
      const db = await openDatabase();
      await replaceStoreContents(db, STORES.futureExpenses, futureExpenses);
      db.close();
    } catch {
      const current = loadFallbackLocalStorage();
      saveFallbackLocalStorage({ ...current, futureExpenses });
    }
  }

  async saveCategories(categories: CategoryItem[]): Promise<void> {
    try {
      const db = await openDatabase();
      await replaceStoreContents(db, STORES.categories, categories);
      db.close();
    } catch {
      const current = loadFallbackLocalStorage();
      saveFallbackLocalStorage({ ...current, categories });
    }
  }

  async savePreferences(preferences: AppPreferences): Promise<void> {
    applyThemeToDom(preferences.theme);
    try {
      const db = await openDatabase();
      await replaceStoreContents<PrefRecord>(db, STORES.preferences, [
        { key: 'theme', value: preferences.theme },
        { key: 'monthlyBudgetCentavos', value: preferences.monthlyBudgetCentavos },
      ]);
      db.close();
    } catch {
      const current = loadFallbackLocalStorage();
      saveFallbackLocalStorage({ ...current, preferences });
    }
  }

  async saveAll(data: LoadedAppData): Promise<void> {
    applyThemeToDom(data.preferences.theme);
    try {
      const db = await openDatabase();
      await Promise.all([
        replaceStoreContents(db, STORES.transactions, data.transactions),
        replaceStoreContents(db, STORES.deliveries, data.deliveries),
        replaceStoreContents(db, STORES.futureExpenses, data.futureExpenses),
        replaceStoreContents(db, STORES.categories, data.categories),
        replaceStoreContents<PrefRecord>(db, STORES.preferences, [
          { key: 'theme', value: data.preferences.theme },
          { key: 'monthlyBudgetCentavos', value: data.preferences.monthlyBudgetCentavos },
        ]),
      ]);
      db.close();
    } catch {
      saveFallbackLocalStorage(data);
    }
  }
}

export const financeStorage = new FinanceStorageRepository();
