import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  AppBackupPayload,
  AppPreferences,
  CategoryItem,
  DeliveryExpenseLinkMode,
  DeliveryRecord,
  DeliveryStatus,
  FutureExpenseRecord,
  FutureExpenseStoredStatus,
  ThemeMode,
  TransactionRecord,
  TransactionType,
} from '../types/finance';
import {
  applyThemeToDom,
  buildDefaultCategories,
  financeStorage,
  readCachedTheme,
} from '../services/storage';
import { setActiveUser } from '../services/firebase';
import {
  buildCategoryPayload,
  buildDeliveryPayload,
  buildFutureExpensePayload,
  buildTransactionPayload,
  commitCloudBatch,
  deleteCategoryFromCloud,
  deleteTransactionFromCloud,
  ensureUserProfile,
  migrateLocalDataToCloud,
  sanitizeFirestoreId,
  saveCategoryToCloud,
  savePreferencesToCloud,
  saveTransactionToCloud,
  subscribeToUserCloudData,
  type BatchWriteOperation,
  type LocalMigrationData,
} from '../services/cloudSync';
import { buildLinkedExpenseFromDelivery } from '../utils/deliveryLogic';
import {
  buildActualExpenseFromFutureExpense,
  buildFutureExpenseFromDelivery,
} from '../utils/futureExpenseLogic';
import { mergeBackupData } from '../utils/exportImport';
import { getManilaTodayISO } from '../utils/manilaDate';

export interface AppUser {
  userId: string;
  username: string;
}

export interface TransactionInput {
  type: TransactionType;
  description: string;
  amountCentavos: number;
  date: string;
  category: string;
  notes: string;
}

export interface FutureExpenseInput {
  description: string;
  expectedAmountCentavos: number;
  expectedPaymentDate: string;
  category: string;
  notes: string;
  status?: FutureExpenseStoredStatus;
}

export interface DeliveryInput {
  itemName: string;
  amountCentavos: number;
  orderDate: string;
  expectedDeliveryDate: string;
  actualDeliveryDate?: string;
  status: DeliveryStatus;
  trackingNumber?: string;
  notes: string;
  linkToExpense: boolean;
  expenseLinkMode?: DeliveryExpenseLinkMode;
}

export type CalculatorWindowMode = 'minimized' | 'expanded' | 'hidden';

export interface AmountTargetRegistration {
  id: string;
  label: string;
  priority: number;
  setAmount: (val: string) => void;
}

export interface PendingLocalMigrationSummary {
  transactionsCount: number;
  futureExpensesCount: number;
  deliveriesCount: number;
  customCategoriesCount: number;
  data: LocalMigrationData;
}

const CALC_MODE_STORAGE_KEY = 'peso_ledger_calc_mode';
const MIGRATED_UID_PREFIX = 'kwartako_migrated_uid_';

function readInitialCalcMode(): CalculatorWindowMode {
  try {
    const val = localStorage.getItem(CALC_MODE_STORAGE_KEY);
    if (val === 'expanded' || val === 'hidden' || val === 'minimized') return val;
  } catch {
    // Ignore
  }
  return 'minimized';
}

function isUidMigrated(uid: string): boolean {
  try {
    return localStorage.getItem(`${MIGRATED_UID_PREFIX}${uid}`) === '1';
  } catch {
    return false;
  }
}

function markUidMigrated(uid: string): void {
  try {
    localStorage.setItem(`${MIGRATED_UID_PREFIX}${uid}`, '1');
  } catch {
    // Ignore
  }
}

interface FinanceContextValue {
  authReady: boolean;
  user: AppUser | null;
  isLoading: boolean;
  isSyncing: boolean;
  isOnline: boolean;
  syncError: string | null;
  clearSyncError: () => void;
  migrationNotice: string | null;
  clearMigrationNotice: () => void;
  pendingLocalMigration: PendingLocalMigrationSummary | null;
  confirmMergeLocalMigration: () => Promise<void>;
  dismissLocalMigration: () => void;
  localBackupCount: number;
  loginWithUsername: (username: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  registerWithUsername: (
    username: string,
    password: string,
    confirmPassword: string
  ) => Promise<{ ok: boolean; error?: string }>;
  signOutAccount: () => Promise<void>;
  todayIso: string;
  transactions: TransactionRecord[];
  deliveries: DeliveryRecord[];
  futureExpenses: FutureExpenseRecord[];
  categories: CategoryItem[];
  preferences: AppPreferences;
  expenseCategories: CategoryItem[];
  incomeCategories: CategoryItem[];
  calcMode: CalculatorWindowMode;
  setCalcMode: (mode: CalculatorWindowMode) => void;
  registerAmountTarget: (target: AmountTargetRegistration) => void;
  unregisterAmountTarget: (id: string) => void;
  focusAmountTarget: (id: string) => void;
  applyCalculatorResultToTarget: (
    valueStr: string
  ) => { ok: boolean; targetLabel?: string; message?: string };
  addTransaction: (input: TransactionInput) => TransactionRecord;
  updateTransaction: (id: string, input: Partial<TransactionInput>) => void;
  deleteTransaction: (id: string) => void;
  addFutureExpense: (input: FutureExpenseInput) => FutureExpenseRecord;
  updateFutureExpense: (id: string, input: Partial<FutureExpenseInput>) => void;
  markFutureExpenseAsPaid: (
    id: string,
    options?: { actualAmountCentavos?: number; actualPaymentDate?: string }
  ) => void;
  markFutureExpenseAsUnpaid: (id: string) => void;
  cancelFutureExpense: (id: string) => void;
  reopenFutureExpense: (id: string) => void;
  deleteFutureExpense: (id: string, alsoDeleteLinkedExpense: boolean) => void;
  addDelivery: (input: DeliveryInput) => DeliveryRecord;
  updateDelivery: (id: string, input: Partial<DeliveryInput>) => void;
  updateDeliveryStatus: (id: string, status: DeliveryStatus) => void;
  deleteDelivery: (id: string, alsoDeleteLinkedExpense: boolean) => void;
  addCustomCategory: (name: string, type: TransactionType) => { ok: boolean; error?: string };
  deleteCustomCategory: (id: string) => void;
  toggleTheme: () => void;
  setTheme: (theme: ThemeMode) => void;
  setMonthlyBudget: (centavos: number | null) => void;
  importBackup: (payload: AppBackupPayload, mode: 'merge' | 'replace') => {
    addedTransactions: number;
    addedDeliveries: number;
    addedFutureExpenses: number;
  };
  clearAllData: () => void;
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function resolveEffectiveLinkMode(input: {
  expenseLinkMode?: DeliveryExpenseLinkMode;
  linkToExpense?: boolean;
}): DeliveryExpenseLinkMode {
  if (input.expenseLinkMode) return input.expenseLinkMode;
  return input.linkToExpense ? 'actual' : 'none';
}

export function FinanceProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<AppUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [syncError, setSyncError] = useState<string | null>(null);
  const [migrationNotice, setMigrationNotice] = useState<string | null>(null);
  const [pendingLocalMigration, setPendingLocalMigration] =
    useState<PendingLocalMigrationSummary | null>(null);
  const [localBackupCount, setLocalBackupCount] = useState(0);

  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryRecord[]>([]);
  const [futureExpenses, setFutureExpenses] = useState<FutureExpenseRecord[]>([]);
  const [customCategories, setCustomCategories] = useState<CategoryItem[]>([]);
  const [preferences, setPreferences] = useState<AppPreferences>(() => ({
    theme: readCachedTheme(),
    monthlyBudgetCentavos: null,
  }));
  const [calcMode, setCalcModeState] = useState<CalculatorWindowMode>(() =>
    readInitialCalcMode()
  );

  const [todayIso, setTodayIso] = useState(() => getManilaTodayISO());

  const defaultCategories = useMemo(() => buildDefaultCategories(), []);
  const categories = useMemo(
    () => [...defaultCategories, ...customCategories],
    [defaultCategories, customCategories]
  );

  const targetsRef = useRef<Map<string, AmountTargetRegistration>>(new Map());
  const lastFocusedTargetIdRef = useRef<string | null>(null);

  const registerAmountTarget = useCallback((target: AmountTargetRegistration) => {
    targetsRef.current.set(target.id, target);
  }, []);

  const unregisterAmountTarget = useCallback((id: string) => {
    targetsRef.current.delete(id);
    if (lastFocusedTargetIdRef.current === id) {
      lastFocusedTargetIdRef.current = null;
    }
  }, []);

  const focusAmountTarget = useCallback((id: string) => {
    if (targetsRef.current.has(id)) {
      lastFocusedTargetIdRef.current = id;
    }
  }, []);

  const applyCalculatorResultToTarget = useCallback(
    (valueStr: string): { ok: boolean; targetLabel?: string; message?: string } => {
      const targets = Array.from(targetsRef.current.values());
      if (targets.length === 0) {
        return {
          ok: false,
          message: 'Open an Income, Expense, or Future Expense form to insert this amount.',
        };
      }
      const maxPriority = Math.max(...targets.map((t) => t.priority));
      const topTargets = targets.filter((t) => t.priority === maxPriority);
      const focused = topTargets.find((t) => t.id === lastFocusedTargetIdRef.current);
      const chosen = focused ?? topTargets[topTargets.length - 1];
      chosen.setAmount(valueStr);
      return { ok: true, targetLabel: chosen.label };
    },
    []
  );

  const setCalcMode = useCallback((mode: CalculatorWindowMode) => {
    setCalcModeState(mode);
    try {
      localStorage.setItem(CALC_MODE_STORAGE_KEY, mode);
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    applyThemeToDom(preferences.theme);
  }, [preferences.theme]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    const interval = setInterval(() => {
      const next = getManilaTodayISO();
      setTodayIso((prev) => (prev === next ? prev : next));
    }, 60_000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    let active = true;
    financeStorage
      .loadAll()
      .then((local) => {
        if (!active) return;
        const customCats = local.categories.filter((c) => !c.isDefault);
        const total =
          local.transactions.length +
          local.futureExpenses.length +
          local.deliveries.length +
          customCats.length;
        setLocalBackupCount(total);
      })
      .catch(() => {
        // Ignore
      });
    return () => {
      active = false;
    };
  }, []);

  // Check auth session on mount
  useEffect(() => {
    let active = true;
    fetch('/api/auth/me')
      .then((res) => res.json())
      .then((data: { user: AppUser | null }) => {
        if (!active) return;
        setUser(data.user);
        setActiveUser(data.user);
        setAuthReady(true);
        if (!data.user) {
          setIsLoading(false);
        }
      })
      .catch(() => {
        if (!active) return;
        setUser(null);
        setActiveUser(null);
        setAuthReady(true);
        setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  // Real-Time Cloud Firestore Sync + Local Migration
  useEffect(() => {
    if (!authReady || !user) return;

    let active = true;
    let unsubCloud: (() => void) | null = null;
    let migrationChecked = false;

    const loadedFlags = {
      tx: false,
      fe: false,
      del: false,
      cat: false,
      pref: false,
    };

    const latestCloud: {
      tx: TransactionRecord[];
      fe: FutureExpenseRecord[];
      del: DeliveryRecord[];
      cat: CategoryItem[];
      hasPrefDoc: boolean;
    } = {
      tx: [],
      fe: [],
      del: [],
      cat: [],
      hasPrefDoc: false,
    };

    const pendingFlags = {
      tx: false,
      fe: false,
      del: false,
      cat: false,
      pref: false,
    };

    const refreshSyncFlag = () => {
      setIsSyncing(
        pendingFlags.tx ||
          pendingFlags.fe ||
          pendingFlags.del ||
          pendingFlags.cat ||
          pendingFlags.pref
      );
    };

    const checkFinishInitialLoadAndMigration = async () => {
      if (
        !loadedFlags.tx ||
        !loadedFlags.fe ||
        !loadedFlags.del ||
        !loadedFlags.cat ||
        !loadedFlags.pref
      ) {
        return;
      }

      if (active) {
        setIsLoading(false);
      }

      if (migrationChecked || isUidMigrated(user.userId)) return;
      migrationChecked = true;

      try {
        const local = await financeStorage.loadAll();
        if (!active) return;

        const existingCloud = {
          transactionIds: new Set(latestCloud.tx.map((t) => sanitizeFirestoreId(t.id))),
          futureExpenseIds: new Set(latestCloud.fe.map((f) => sanitizeFirestoreId(f.id))),
          deliveryIds: new Set(latestCloud.del.map((d) => sanitizeFirestoreId(d.id))),
          categoryIds: new Set(latestCloud.cat.map((c) => sanitizeFirestoreId(c.id))),
          hasPreferencesDoc: latestCloud.hasPrefDoc,
        };

        const unmigratedTx = local.transactions.filter(
          (t) => !existingCloud.transactionIds.has(sanitizeFirestoreId(t.id))
        );
        const unmigratedFe = local.futureExpenses.filter(
          (f) => !existingCloud.futureExpenseIds.has(sanitizeFirestoreId(f.id))
        );
        const unmigratedDel = local.deliveries.filter(
          (d) => !existingCloud.deliveryIds.has(sanitizeFirestoreId(d.id))
        );
        const unmigratedCustomCats = local.categories.filter(
          (c) => !c.isDefault && !existingCloud.categoryIds.has(sanitizeFirestoreId(c.id))
        );
        const hasBudgetToMigrate =
          !existingCloud.hasPreferencesDoc &&
          Boolean(local.preferences.monthlyBudgetCentavos && local.preferences.monthlyBudgetCentavos > 0);

        const totalNewLocal =
          unmigratedTx.length +
          unmigratedFe.length +
          unmigratedDel.length +
          unmigratedCustomCats.length;

        if (totalNewLocal === 0 && !hasBudgetToMigrate) {
          markUidMigrated(user.userId);
          return;
        }

        const cloudHasExistingRecords =
          latestCloud.tx.length > 0 ||
          latestCloud.fe.length > 0 ||
          latestCloud.del.length > 0 ||
          latestCloud.cat.length > 0;

        const migrationPayload: LocalMigrationData = {
          transactions: unmigratedTx,
          futureExpenses: unmigratedFe,
          deliveries: unmigratedDel,
          customCategories: unmigratedCustomCats,
          preferences: local.preferences,
        };

        if (!cloudHasExistingRecords) {
          const result = await migrateLocalDataToCloud(user.userId, migrationPayload, existingCloud);
          if (!active) return;
          markUidMigrated(user.userId);
          const migratedCount =
            result.migratedTransactions +
            result.migratedFutureExpenses +
            result.migratedDeliveries +
            result.migratedCategories;
          if (migratedCount > 0) {
            setMigrationNotice(
              `Safely synced ${migratedCount} existing local record${
                migratedCount === 1 ? '' : 's'
              } to your cloud account.`
            );
          }
        } else {
          setPendingLocalMigration({
            transactionsCount: unmigratedTx.length,
            futureExpensesCount: unmigratedFe.length,
            deliveriesCount: unmigratedDel.length,
            customCategoriesCount: unmigratedCustomCats.length,
            data: migrationPayload,
          });
        }
      } catch (err) {
        if (!active) return;
        setSyncError(err instanceof Error ? err.message : 'Failed to check local migration.');
      }
    };

    setIsLoading(true);
    setSyncError(null);

    ensureUserProfile(user.userId, user.username)
      .then(() => {
        if (!active) return;
        unsubCloud = subscribeToUserCloudData(user.userId, {
          onTransactions: (items, pending) => {
            if (!active) return;
            latestCloud.tx = items;
            loadedFlags.tx = true;
            pendingFlags.tx = pending;
            setTransactions(items);
            refreshSyncFlag();
            void checkFinishInitialLoadAndMigration();
          },
          onFutureExpenses: (items, pending) => {
            if (!active) return;
            latestCloud.fe = items;
            loadedFlags.fe = true;
            pendingFlags.fe = pending;
            setFutureExpenses(items);
            refreshSyncFlag();
            void checkFinishInitialLoadAndMigration();
          },
          onDeliveries: (items, pending) => {
            if (!active) return;
            latestCloud.del = items;
            loadedFlags.del = true;
            pendingFlags.del = pending;
            setDeliveries(items);
            refreshSyncFlag();
            void checkFinishInitialLoadAndMigration();
          },
          onCustomCategories: (items, pending) => {
            if (!active) return;
            latestCloud.cat = items;
            loadedFlags.cat = true;
            pendingFlags.cat = pending;
            setCustomCategories(items);
            refreshSyncFlag();
            void checkFinishInitialLoadAndMigration();
          },
          onPreferences: (prefs, pending) => {
            if (!active) return;
            latestCloud.hasPrefDoc = prefs !== null;
            loadedFlags.pref = true;
            pendingFlags.pref = pending;
            if (prefs) {
              setPreferences((prev) => ({
                theme: prefs.theme ?? prev.theme,
                monthlyBudgetCentavos:
                  prefs.monthlyBudgetCentavos !== undefined
                    ? prefs.monthlyBudgetCentavos
                    : prev.monthlyBudgetCentavos,
              }));
            }
            refreshSyncFlag();
            void checkFinishInitialLoadAndMigration();
          },
          onError: (err) => {
            if (!active) return;
            setSyncError(err.message);
            setIsLoading(false);
          },
        });
      })
      .catch((err) => {
        if (!active) return;
        setSyncError(err instanceof Error ? err.message : 'Failed to connect to cloud account.');
        setIsLoading(false);
      });

    return () => {
      active = false;
      if (unsubCloud) unsubCloud();
    };
  }, [authReady, user]);

  const confirmMergeLocalMigration = useCallback(async () => {
    if (!user || !pendingLocalMigration) return;
    setSyncError(null);
    try {
      const existingCloud = {
        transactionIds: new Set(transactions.map((t) => sanitizeFirestoreId(t.id))),
        futureExpenseIds: new Set(futureExpenses.map((f) => sanitizeFirestoreId(f.id))),
        deliveryIds: new Set(deliveries.map((d) => sanitizeFirestoreId(d.id))),
        categoryIds: new Set(customCategories.map((c) => sanitizeFirestoreId(c.id))),
        hasPreferencesDoc: true,
      };
      const result = await migrateLocalDataToCloud(
        user.userId,
        pendingLocalMigration.data,
        existingCloud
      );
      markUidMigrated(user.userId);
      setPendingLocalMigration(null);
      const count =
        result.migratedTransactions +
        result.migratedFutureExpenses +
        result.migratedDeliveries +
        result.migratedCategories;
      setMigrationNotice(
        `Merged ${count} local record${count === 1 ? '' : 's'} into your cloud account.`
      );
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Failed to merge local data.');
    }
  }, [user, pendingLocalMigration, transactions, futureExpenses, deliveries, customCategories]);

  const dismissLocalMigration = useCallback(() => {
    if (user) {
      markUidMigrated(user.userId);
    }
    setPendingLocalMigration(null);
  }, [user]);

  const clearSyncError = useCallback(() => setSyncError(null), []);
  const clearMigrationNotice = useCallback(() => setMigrationNotice(null), []);

  // ---- Authentication Actions ----

  const loginWithUsername = useCallback(
    async (username: string, password: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password }),
        });
        const data = await res.json();
        if (!res.ok) {
          return { ok: false, error: data.error || 'Login failed.' };
        }
        setUser(data.user);
        setActiveUser(data.user);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Login failed.' };
      }
    },
    []
  );

  const registerWithUsername = useCallback(
    async (
      username: string,
      password: string,
      confirmPassword: string
    ): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password, confirmPassword }),
        });
        const data = await res.json();
        if (!res.ok) {
          return { ok: false, error: data.error || 'Registration failed.' };
        }
        setUser(data.user);
        setActiveUser(data.user);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Registration failed.' };
      }
    },
    []
  );

  const signOutAccount = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore
    }
    setUser(null);
    setActiveUser(null);
    setTransactions([]);
    setDeliveries([]);
    setFutureExpenses([]);
    setCustomCategories([]);
  }, []);

  const runCloudTask = useCallback((promise: Promise<void>) => {
    promise.catch((err) => {
      setSyncError(err instanceof Error ? err.message : 'Failed to save changes to cloud.');
    });
  }, []);

  // ---- Transactions CRUD ----

  const addTransaction = useCallback(
    (input: TransactionInput): TransactionRecord => {
      const now = new Date().toISOString();
      const record: TransactionRecord = {
        id: generateId(input.type === 'income' ? 'inc' : 'exp'),
        type: input.type,
        description: input.description.trim(),
        amountCentavos: input.amountCentavos,
        date: input.date,
        category: input.category.trim(),
        notes: input.notes.trim(),
        createdAt: now,
        updatedAt: now,
      };
      setTransactions((prev) => [record, ...prev]);
      if (user) {
        runCloudTask(saveTransactionToCloud(user.userId, record, true));
      }
      return record;
    },
    [user, runCloudTask]
  );

  const updateTransaction = useCallback(
    (id: string, input: Partial<TransactionInput>) => {
      const now = new Date().toISOString();
      const target = transactions.find((t) => t.id === id);
      if (!target) return;

      const updatedTx: TransactionRecord = {
        ...target,
        ...input,
        description:
          input.description !== undefined ? input.description.trim() : target.description,
        category: input.category !== undefined ? input.category.trim() : target.category,
        notes: input.notes !== undefined ? input.notes.trim() : target.notes,
        updatedAt: now,
      };

      setTransactions((prev) => prev.map((tx) => (tx.id === id ? updatedTx : tx)));

      const ops: BatchWriteOperation[] = [];
      if (user) {
        ops.push({
          kind: 'update',
          collectionName: 'transactions',
          docId: id,
          data: buildTransactionPayload(user.userId, updatedTx, false),
        });
      }

      if (target.linkedFutureExpenseId) {
        const linkedFe = futureExpenses.find((f) => f.id === target.linkedFutureExpenseId);
        if (linkedFe) {
          const updatedFe: FutureExpenseRecord = {
            ...linkedFe,
            actualAmountCentavos: input.amountCentavos ?? linkedFe.actualAmountCentavos,
            actualPaymentDate: input.date ?? linkedFe.actualPaymentDate,
            description:
              input.description !== undefined
                ? input.description.trim()
                : linkedFe.description,
            category: input.category !== undefined ? input.category.trim() : linkedFe.category,
            updatedAt: now,
          };
          setFutureExpenses((prev) =>
            prev.map((fe) => (fe.id === updatedFe.id ? updatedFe : fe))
          );
          if (user) {
            ops.push({
              kind: 'update',
              collectionName: 'futureExpenses',
              docId: updatedFe.id,
              data: buildFutureExpensePayload(user.userId, updatedFe, false),
            });
          }
        }
      }

      if (user && ops.length > 0) {
        runCloudTask(commitCloudBatch(user.userId, ops));
      }
    },
    [user, transactions, futureExpenses, runCloudTask]
  );

  const deleteTransaction = useCallback(
    (id: string) => {
      const now = new Date().toISOString();
      const target = transactions.find((t) => t.id === id);
      setTransactions((prev) => prev.filter((t) => t.id !== id));

      const ops: BatchWriteOperation[] = [];
      if (user) {
        ops.push({ kind: 'delete', collectionName: 'transactions', docId: id });
      }

      if (target?.linkedFutureExpenseId) {
        const linkedFe = futureExpenses.find((f) => f.id === target.linkedFutureExpenseId);
        if (linkedFe) {
          const revertedFe: FutureExpenseRecord = {
            ...linkedFe,
            status: 'Pending',
            actualAmountCentavos: undefined,
            actualPaymentDate: undefined,
            linkedExpenseId: undefined,
            updatedAt: now,
          };
          setFutureExpenses((prev) =>
            prev.map((fe) => (fe.id === revertedFe.id ? revertedFe : fe))
          );
          if (user) {
            ops.push({
              kind: 'update',
              collectionName: 'futureExpenses',
              docId: revertedFe.id,
              data: buildFutureExpensePayload(user.userId, revertedFe, false),
            });
          }
        }
      }

      if (target?.linkedDeliveryId) {
        const linkedDel = deliveries.find((d) => d.id === target.linkedDeliveryId);
        if (linkedDel) {
          const updatedDel: DeliveryRecord =
            linkedDel.expenseLinkMode === 'future'
              ? { ...linkedDel, linkedExpenseId: undefined, updatedAt: now }
              : {
                  ...linkedDel,
                  linkToExpense: false,
                  expenseLinkMode: 'none',
                  linkedExpenseId: undefined,
                  updatedAt: now,
                };
          setDeliveries((prev) => prev.map((d) => (d.id === updatedDel.id ? updatedDel : d)));
          if (user) {
            ops.push({
              kind: 'update',
              collectionName: 'deliveries',
              docId: updatedDel.id,
              data: buildDeliveryPayload(user.userId, updatedDel, false),
            });
          }
        }
      }

      if (user && ops.length > 0) {
        if (ops.length === 1) {
          runCloudTask(deleteTransactionFromCloud(user.userId, id));
        } else {
          runCloudTask(commitCloudBatch(user.userId, ops));
        }
      }
    },
    [user, transactions, deliveries, futureExpenses, runCloudTask]
  );

  // ---- Future Expenses CRUD & Payment Conversion ----

  const addFutureExpense = useCallback(
    (input: FutureExpenseInput): FutureExpenseRecord => {
      const now = new Date().toISOString();
      const record: FutureExpenseRecord = {
        id: generateId('fexp'),
        description: input.description.trim(),
        expectedAmountCentavos: input.expectedAmountCentavos,
        expectedPaymentDate: input.expectedPaymentDate,
        category: input.category.trim(),
        notes: input.notes.trim(),
        status: input.status ?? 'Pending',
        createdAt: now,
        updatedAt: now,
      };
      setFutureExpenses((prev) => [record, ...prev]);
      if (user) {
        runCloudTask(
          commitCloudBatch(user.userId, [
            {
              kind: 'set',
              collectionName: 'futureExpenses',
              docId: record.id,
              data: buildFutureExpensePayload(user.userId, record, true),
            },
          ])
        );
      }
      return record;
    },
    [user, runCloudTask]
  );

  const updateFutureExpense = useCallback(
    (id: string, input: Partial<FutureExpenseInput>) => {
      const now = new Date().toISOString();
      const existing = futureExpenses.find((f) => f.id === id);
      if (!existing) return;

      const updatedFe: FutureExpenseRecord = {
        ...existing,
        ...input,
        description:
          input.description !== undefined ? input.description.trim() : existing.description,
        category: input.category !== undefined ? input.category.trim() : existing.category,
        notes: input.notes !== undefined ? input.notes.trim() : existing.notes,
        updatedAt: now,
      };

      setFutureExpenses((prev) => prev.map((fe) => (fe.id === id ? updatedFe : fe)));

      const ops: BatchWriteOperation[] = [];
      if (user) {
        ops.push({
          kind: 'update',
          collectionName: 'futureExpenses',
          docId: id,
          data: buildFutureExpensePayload(user.userId, updatedFe, false),
        });
      }

      if (updatedFe.status === 'Paid' && updatedFe.linkedExpenseId) {
        const linkedTx = transactions.find((tx) => tx.id === updatedFe.linkedExpenseId);
        if (linkedTx) {
          const updatedTx: TransactionRecord = {
            ...linkedTx,
            description: updatedFe.description,
            category: updatedFe.category,
            notes: updatedFe.notes,
            updatedAt: now,
          };
          setTransactions((prev) =>
            prev.map((tx) => (tx.id === updatedTx.id ? updatedTx : tx))
          );
          if (user) {
            ops.push({
              kind: 'update',
              collectionName: 'transactions',
              docId: updatedTx.id,
              data: buildTransactionPayload(user.userId, updatedTx, false),
            });
          }
        }
      }

      if (user && ops.length > 0) {
        runCloudTask(commitCloudBatch(user.userId, ops));
      }
    },
    [user, futureExpenses, transactions, runCloudTask]
  );

  const markFutureExpenseAsPaid = useCallback(
    (
      id: string,
      options?: { actualAmountCentavos?: number; actualPaymentDate?: string }
    ) => {
      const target = futureExpenses.find((f) => f.id === id);
      if (!target) return;

      const now = new Date().toISOString();
      const actualAmountCentavos =
        options?.actualAmountCentavos ?? target.expectedAmountCentavos;
      const actualPaymentDate = options?.actualPaymentDate ?? todayIso;

      const existingLinkedTx =
        (target.linkedExpenseId
          ? transactions.find((t) => t.id === target.linkedExpenseId)
          : undefined) ??
        transactions.find((t) => t.linkedFutureExpenseId === target.id);

      const expenseId = existingLinkedTx?.id ?? generateId('exp');
      const actualTx = buildActualExpenseFromFutureExpense(
        target,
        expenseId,
        actualAmountCentavos,
        actualPaymentDate,
        existingLinkedTx
      );

      const updatedFe: FutureExpenseRecord = {
        ...target,
        status: 'Paid',
        actualAmountCentavos,
        actualPaymentDate,
        linkedExpenseId: expenseId,
        updatedAt: now,
      };

      setFutureExpenses((prev) => prev.map((fe) => (fe.id === id ? updatedFe : fe)));
      setTransactions((prev) =>
        existingLinkedTx
          ? prev.map((t) => (t.id === existingLinkedTx.id ? actualTx : t))
          : [actualTx, ...prev]
      );

      const ops: BatchWriteOperation[] = [];
      if (user) {
        ops.push({
          kind: existingLinkedTx ? 'update' : 'set',
          collectionName: 'transactions',
          docId: expenseId,
          data: buildTransactionPayload(user.userId, actualTx, !existingLinkedTx),
        });
        ops.push({
          kind: 'update',
          collectionName: 'futureExpenses',
          docId: id,
          data: buildFutureExpensePayload(user.userId, updatedFe, false),
        });
      }

      if (target.linkedDeliveryId) {
        const linkedDel = deliveries.find((d) => d.id === target.linkedDeliveryId);
        if (linkedDel) {
          const updatedDel: DeliveryRecord = {
            ...linkedDel,
            linkedExpenseId: expenseId,
            updatedAt: now,
          };
          setDeliveries((prev) =>
            prev.map((d) => (d.id === updatedDel.id ? updatedDel : d))
          );
          if (user) {
            ops.push({
              kind: 'update',
              collectionName: 'deliveries',
              docId: updatedDel.id,
              data: buildDeliveryPayload(user.userId, updatedDel, false),
            });
          }
        }
      }

      if (user && ops.length > 0) {
        runCloudTask(commitCloudBatch(user.userId, ops));
      }
    },
    [user, futureExpenses, transactions, deliveries, todayIso, runCloudTask]
  );

  const markFutureExpenseAsUnpaid = useCallback(
    (id: string) => {
      const target = futureExpenses.find((f) => f.id === id);
      if (!target) return;
      const now = new Date().toISOString();

      const removedTxIds = transactions
        .filter((t) => t.id === target.linkedExpenseId || t.linkedFutureExpenseId === id)
        .map((t) => t.id);

      const updatedFe: FutureExpenseRecord = {
        ...target,
        status: 'Pending',
        actualAmountCentavos: undefined,
        actualPaymentDate: undefined,
        linkedExpenseId: undefined,
        updatedAt: now,
      };

      setTransactions((prev) => prev.filter((t) => !removedTxIds.includes(t.id)));
      setFutureExpenses((prev) => prev.map((fe) => (fe.id === id ? updatedFe : fe)));

      const ops: BatchWriteOperation[] = [];
      if (user) {
        for (const txId of removedTxIds) {
          ops.push({ kind: 'delete', collectionName: 'transactions', docId: txId });
        }
        ops.push({
          kind: 'update',
          collectionName: 'futureExpenses',
          docId: id,
          data: buildFutureExpensePayload(user.userId, updatedFe, false),
        });
      }

      if (target.linkedDeliveryId) {
        const linkedDel = deliveries.find((d) => d.id === target.linkedDeliveryId);
        if (linkedDel) {
          const updatedDel: DeliveryRecord = {
            ...linkedDel,
            linkedExpenseId: undefined,
            updatedAt: now,
          };
          setDeliveries((prev) =>
            prev.map((d) => (d.id === updatedDel.id ? updatedDel : d))
          );
          if (user) {
            ops.push({
              kind: 'update',
              collectionName: 'deliveries',
              docId: updatedDel.id,
              data: buildDeliveryPayload(user.userId, updatedDel, false),
            });
          }
        }
      }

      if (user && ops.length > 0) {
        runCloudTask(commitCloudBatch(user.userId, ops));
      }
    },
    [user, futureExpenses, transactions, deliveries, runCloudTask]
  );

  const cancelFutureExpense = useCallback(
    (id: string) => {
      const target = futureExpenses.find((f) => f.id === id);
      if (!target) return;
      const now = new Date().toISOString();

      const removedTxIds = target.linkedExpenseId
        ? transactions
            .filter((t) => t.id === target.linkedExpenseId || t.linkedFutureExpenseId === id)
            .map((t) => t.id)
        : [];

      const updatedFe: FutureExpenseRecord = {
        ...target,
        status: 'Cancelled',
        actualAmountCentavos: undefined,
        actualPaymentDate: undefined,
        linkedExpenseId: undefined,
        updatedAt: now,
      };

      setFutureExpenses((prev) => prev.map((fe) => (fe.id === id ? updatedFe : fe)));
      if (removedTxIds.length > 0) {
        setTransactions((prev) => prev.filter((t) => !removedTxIds.includes(t.id)));
      }

      if (user) {
        const ops: BatchWriteOperation[] = [
          {
            kind: 'update',
            collectionName: 'futureExpenses',
            docId: id,
            data: buildFutureExpensePayload(user.userId, updatedFe, false),
          },
          ...removedTxIds.map((txId) => ({
            kind: 'delete' as const,
            collectionName: 'transactions' as const,
            docId: txId,
          })),
        ];
        runCloudTask(commitCloudBatch(user.userId, ops));
      }
    },
    [user, futureExpenses, transactions, runCloudTask]
  );

  const reopenFutureExpense = useCallback(
    (id: string) => {
      const target = futureExpenses.find((f) => f.id === id);
      if (!target) return;
      const now = new Date().toISOString();
      const updatedFe: FutureExpenseRecord = {
        ...target,
        status: 'Pending',
        updatedAt: now,
      };
      setFutureExpenses((prev) => prev.map((fe) => (fe.id === id ? updatedFe : fe)));
      if (user) {
        runCloudTask(
          commitCloudBatch(user.userId, [
            {
              kind: 'update',
              collectionName: 'futureExpenses',
              docId: id,
              data: buildFutureExpensePayload(user.userId, updatedFe, false),
            },
          ])
        );
      }
    },
    [user, futureExpenses, runCloudTask]
  );

  const deleteFutureExpense = useCallback(
    (id: string, alsoDeleteLinkedExpense: boolean) => {
      const target = futureExpenses.find((f) => f.id === id);
      const now = new Date().toISOString();
      setFutureExpenses((prev) => prev.filter((f) => f.id !== id));

      const ops: BatchWriteOperation[] = [];
      if (user) {
        ops.push({ kind: 'delete', collectionName: 'futureExpenses', docId: id });
      }

      if (target?.linkedExpenseId) {
        if (alsoDeleteLinkedExpense) {
          const removedIds = transactions
            .filter((t) => t.id === target.linkedExpenseId || t.linkedFutureExpenseId === id)
            .map((t) => t.id);
          setTransactions((prev) => prev.filter((t) => !removedIds.includes(t.id)));
          if (user) {
            for (const txId of removedIds) {
              ops.push({ kind: 'delete', collectionName: 'transactions', docId: txId });
            }
          }
        } else {
          const linkedTx = transactions.find((t) => t.id === target.linkedExpenseId);
          if (linkedTx) {
            const unlinkedTx: TransactionRecord = {
              ...linkedTx,
              linkedFutureExpenseId: undefined,
              updatedAt: now,
            };
            setTransactions((prev) =>
              prev.map((t) => (t.id === unlinkedTx.id ? unlinkedTx : t))
            );
            if (user) {
              ops.push({
                kind: 'update',
                collectionName: 'transactions',
                docId: unlinkedTx.id,
                data: buildTransactionPayload(user.userId, unlinkedTx, false),
              });
            }
          }
        }
      }

      if (target?.linkedDeliveryId) {
        const linkedDel = deliveries.find((d) => d.id === target.linkedDeliveryId);
        if (linkedDel) {
          const updatedDel: DeliveryRecord = {
            ...linkedDel,
            expenseLinkMode:
              linkedDel.linkedExpenseId && !alsoDeleteLinkedExpense ? 'actual' : 'none',
            linkToExpense: Boolean(linkedDel.linkedExpenseId && !alsoDeleteLinkedExpense),
            linkedFutureExpenseId: undefined,
            linkedExpenseId: alsoDeleteLinkedExpense ? undefined : linkedDel.linkedExpenseId,
            updatedAt: now,
          };
          setDeliveries((prev) =>
            prev.map((d) => (d.id === updatedDel.id ? updatedDel : d))
          );
          if (user) {
            ops.push({
              kind: 'update',
              collectionName: 'deliveries',
              docId: updatedDel.id,
              data: buildDeliveryPayload(user.userId, updatedDel, false),
            });
          }
        }
      }

      if (user && ops.length > 0) {
        runCloudTask(commitCloudBatch(user.userId, ops));
      }
    },
    [user, futureExpenses, transactions, deliveries, runCloudTask]
  );

  // ---- Shopee Deliveries CRUD & Synchronization ----

  const addDelivery = useCallback(
    (input: DeliveryInput): DeliveryRecord => {
      const now = new Date().toISOString();
      const deliveryId = generateId('del');
      const mode = resolveEffectiveLinkMode(input);

      const linkedExpenseId = mode === 'actual' ? generateId('exp') : undefined;
      const linkedFutureExpenseId = mode === 'future' ? generateId('fexp') : undefined;

      const delivery: DeliveryRecord = {
        id: deliveryId,
        itemName: input.itemName.trim(),
        amountCentavos: input.amountCentavos,
        orderDate: input.orderDate,
        expectedDeliveryDate: input.expectedDeliveryDate,
        actualDeliveryDate: input.actualDeliveryDate || undefined,
        status: input.status,
        trackingNumber: input.trackingNumber?.trim() || undefined,
        notes: input.notes.trim(),
        linkToExpense: mode === 'actual',
        expenseLinkMode: mode,
        linkedExpenseId,
        linkedFutureExpenseId,
        provider: 'manual',
        createdAt: now,
        updatedAt: now,
      };

      setDeliveries((prev) => [delivery, ...prev]);

      const ops: BatchWriteOperation[] = [];
      if (user) {
        ops.push({
          kind: 'set',
          collectionName: 'deliveries',
          docId: deliveryId,
          data: buildDeliveryPayload(user.userId, delivery, true),
        });
      }

      if (mode === 'actual' && linkedExpenseId) {
        const linkedExpense = buildLinkedExpenseFromDelivery(delivery, linkedExpenseId);
        setTransactions((prev) => [linkedExpense, ...prev]);
        if (user) {
          ops.push({
            kind: 'set',
            collectionName: 'transactions',
            docId: linkedExpenseId,
            data: buildTransactionPayload(user.userId, linkedExpense, true),
          });
        }
      } else if (mode === 'future' && linkedFutureExpenseId) {
        const linkedFuture = buildFutureExpenseFromDelivery(delivery, linkedFutureExpenseId);
        setFutureExpenses((prev) => [linkedFuture, ...prev]);
        if (user) {
          ops.push({
            kind: 'set',
            collectionName: 'futureExpenses',
            docId: linkedFutureExpenseId,
            data: buildFutureExpensePayload(user.userId, linkedFuture, true),
          });
        }
      }

      if (user && ops.length > 0) {
        runCloudTask(commitCloudBatch(user.userId, ops));
      }

      return delivery;
    },
    [user, runCloudTask]
  );

  const updateDelivery = useCallback(
    (id: string, input: Partial<DeliveryInput>) => {
      const existing = deliveries.find((d) => d.id === id);
      if (!existing) return;

      const now = new Date().toISOString();
      const currentMode: DeliveryExpenseLinkMode =
        existing.expenseLinkMode ?? (existing.linkToExpense ? 'actual' : 'none');

      const nextMode: DeliveryExpenseLinkMode =
        input.expenseLinkMode !== undefined
          ? input.expenseLinkMode
          : input.linkToExpense !== undefined
          ? input.linkToExpense
            ? 'actual'
            : 'none'
          : currentMode;

      let nextLinkedExpenseId = existing.linkedExpenseId;
      let nextLinkedFutureExpenseId = existing.linkedFutureExpenseId;
      let nextTransactions = [...transactions];
      let nextFutureExpenses = [...futureExpenses];
      const ops: BatchWriteOperation[] = [];

      const mergedDelivery: DeliveryRecord = {
        ...existing,
        ...input,
        itemName: input.itemName !== undefined ? input.itemName.trim() : existing.itemName,
        trackingNumber:
          input.trackingNumber !== undefined
            ? input.trackingNumber.trim() || undefined
            : existing.trackingNumber,
        notes: input.notes !== undefined ? input.notes.trim() : existing.notes,
        actualDeliveryDate:
          input.actualDeliveryDate !== undefined
            ? input.actualDeliveryDate || undefined
            : existing.actualDeliveryDate,
        linkToExpense: nextMode === 'actual',
        expenseLinkMode: nextMode,
        updatedAt: now,
      };

      if (nextMode === 'actual') {
        if (nextLinkedFutureExpenseId) {
          const oldFe = nextFutureExpenses.find((f) => f.id === nextLinkedFutureExpenseId);
          nextFutureExpenses = nextFutureExpenses.filter(
            (f) => f.id !== nextLinkedFutureExpenseId
          );
          if (user) {
            ops.push({
              kind: 'delete',
              collectionName: 'futureExpenses',
              docId: nextLinkedFutureExpenseId,
            });
          }
          if (oldFe?.linkedExpenseId) {
            nextLinkedExpenseId = oldFe.linkedExpenseId;
          }
          nextLinkedFutureExpenseId = undefined;
        }

        const existingLinkedTx =
          (nextLinkedExpenseId
            ? nextTransactions.find((t) => t.id === nextLinkedExpenseId)
            : undefined) ?? nextTransactions.find((t) => t.linkedDeliveryId === id);

        if (existingLinkedTx) {
          nextLinkedExpenseId = existingLinkedTx.id;
          const updatedTx: TransactionRecord = {
            ...buildLinkedExpenseFromDelivery(
              mergedDelivery,
              existingLinkedTx.id,
              existingLinkedTx
            ),
            linkedFutureExpenseId: undefined,
          };
          nextTransactions = nextTransactions.map((t) =>
            t.id === existingLinkedTx.id ? updatedTx : t
          );
          if (user) {
            ops.push({
              kind: 'update',
              collectionName: 'transactions',
              docId: updatedTx.id,
              data: buildTransactionPayload(user.userId, updatedTx, false),
            });
          }
        } else {
          nextLinkedExpenseId = generateId('exp');
          const newTx = buildLinkedExpenseFromDelivery(mergedDelivery, nextLinkedExpenseId);
          nextTransactions = [newTx, ...nextTransactions];
          if (user) {
            ops.push({
              kind: 'set',
              collectionName: 'transactions',
              docId: newTx.id,
              data: buildTransactionPayload(user.userId, newTx, true),
            });
          }
        }
      } else if (nextMode === 'future') {
        if (currentMode === 'actual' && nextLinkedExpenseId) {
          const removedTxId = nextLinkedExpenseId;
          nextTransactions = nextTransactions.filter((t) => t.id !== removedTxId);
          if (user) {
            ops.push({ kind: 'delete', collectionName: 'transactions', docId: removedTxId });
          }
          nextLinkedExpenseId = undefined;
        }

        const existingFe =
          (nextLinkedFutureExpenseId
            ? nextFutureExpenses.find((f) => f.id === nextLinkedFutureExpenseId)
            : undefined) ?? nextFutureExpenses.find((f) => f.linkedDeliveryId === id);

        if (existingFe) {
          nextLinkedFutureExpenseId = existingFe.id;
          const updatedFe = buildFutureExpenseFromDelivery(
            mergedDelivery,
            existingFe.id,
            existingFe
          );
          nextFutureExpenses = nextFutureExpenses.map((f) =>
            f.id === existingFe.id ? updatedFe : f
          );
          if (user) {
            ops.push({
              kind: 'update',
              collectionName: 'futureExpenses',
              docId: updatedFe.id,
              data: buildFutureExpensePayload(user.userId, updatedFe, false),
            });
          }
          if (existingFe.status === 'Paid' && existingFe.linkedExpenseId) {
            nextLinkedExpenseId = existingFe.linkedExpenseId;
            const syncedTx = nextTransactions.find((t) => t.id === existingFe.linkedExpenseId);
            if (syncedTx) {
              const updatedSyncedTx: TransactionRecord = {
                ...syncedTx,
                description: updatedFe.description,
                notes: updatedFe.notes,
                updatedAt: now,
              };
              nextTransactions = nextTransactions.map((t) =>
                t.id === updatedSyncedTx.id ? updatedSyncedTx : t
              );
              if (user) {
                ops.push({
                  kind: 'update',
                  collectionName: 'transactions',
                  docId: updatedSyncedTx.id,
                  data: buildTransactionPayload(user.userId, updatedSyncedTx, false),
                });
              }
            }
          }
        } else {
          nextLinkedFutureExpenseId = generateId('fexp');
          const newFe = buildFutureExpenseFromDelivery(
            mergedDelivery,
            nextLinkedFutureExpenseId
          );
          nextFutureExpenses = [newFe, ...nextFutureExpenses];
          if (user) {
            ops.push({
              kind: 'set',
              collectionName: 'futureExpenses',
              docId: newFe.id,
              data: buildFutureExpensePayload(user.userId, newFe, true),
            });
          }
        }
      } else {
        if (nextLinkedExpenseId) {
          const removedId = nextLinkedExpenseId;
          nextTransactions = nextTransactions.filter((t) => t.id !== removedId);
          if (user) {
            ops.push({ kind: 'delete', collectionName: 'transactions', docId: removedId });
          }
          nextLinkedExpenseId = undefined;
        }
        if (nextLinkedFutureExpenseId) {
          const oldFe = nextFutureExpenses.find((f) => f.id === nextLinkedFutureExpenseId);
          if (oldFe?.linkedExpenseId) {
            const oldPaidTxId = oldFe.linkedExpenseId;
            nextTransactions = nextTransactions.filter((t) => t.id !== oldPaidTxId);
            if (user) {
              ops.push({ kind: 'delete', collectionName: 'transactions', docId: oldPaidTxId });
            }
          }
          const removedFeId = nextLinkedFutureExpenseId;
          nextFutureExpenses = nextFutureExpenses.filter((f) => f.id !== removedFeId);
          if (user) {
            ops.push({ kind: 'delete', collectionName: 'futureExpenses', docId: removedFeId });
          }
          nextLinkedFutureExpenseId = undefined;
        }
      }

      const finalDelivery: DeliveryRecord = {
        ...mergedDelivery,
        linkedExpenseId: nextLinkedExpenseId,
        linkedFutureExpenseId: nextLinkedFutureExpenseId,
      };

      setDeliveries((prev) => prev.map((d) => (d.id === id ? finalDelivery : d)));
      setTransactions(nextTransactions);
      setFutureExpenses(nextFutureExpenses);

      if (user) {
        ops.push({
          kind: 'update',
          collectionName: 'deliveries',
          docId: id,
          data: buildDeliveryPayload(user.userId, finalDelivery, false),
        });
        runCloudTask(commitCloudBatch(user.userId, ops));
      }
    },
    [user, deliveries, transactions, futureExpenses, runCloudTask]
  );

  const updateDeliveryStatus = useCallback(
    (id: string, status: DeliveryStatus) => {
      const existing = deliveries.find((d) => d.id === id);
      if (!existing) return;
      const actualDeliveryDate =
        status === 'Delivered'
          ? existing.actualDeliveryDate || todayIso
          : existing.actualDeliveryDate;
      updateDelivery(id, { status, actualDeliveryDate });
    },
    [deliveries, todayIso, updateDelivery]
  );

  const deleteDelivery = useCallback(
    (id: string, alsoDeleteLinkedExpense: boolean) => {
      const target = deliveries.find((d) => d.id === id);
      const now = new Date().toISOString();
      setDeliveries((prev) => prev.filter((d) => d.id !== id));

      const ops: BatchWriteOperation[] = [];
      if (user) {
        ops.push({ kind: 'delete', collectionName: 'deliveries', docId: id });
      }

      if (target?.linkedFutureExpenseId) {
        if (alsoDeleteLinkedExpense) {
          const fe = futureExpenses.find((f) => f.id === target.linkedFutureExpenseId);
          setFutureExpenses((prev) =>
            prev.filter((f) => f.id !== target.linkedFutureExpenseId)
          );
          if (user) {
            ops.push({
              kind: 'delete',
              collectionName: 'futureExpenses',
              docId: target.linkedFutureExpenseId,
            });
          }
          if (fe?.linkedExpenseId || target.linkedExpenseId) {
            const removedTxIds = transactions
              .filter(
                (t) =>
                  t.id === fe?.linkedExpenseId ||
                  t.id === target.linkedExpenseId ||
                  t.linkedDeliveryId === id
              )
              .map((t) => t.id);
            setTransactions((prev) => prev.filter((t) => !removedTxIds.includes(t.id)));
            if (user) {
              for (const txId of removedTxIds) {
                ops.push({ kind: 'delete', collectionName: 'transactions', docId: txId });
              }
            }
          }
        } else {
          const fe = futureExpenses.find((f) => f.id === target.linkedFutureExpenseId);
          if (fe) {
            const updatedFe: FutureExpenseRecord = {
              ...fe,
              linkedDeliveryId: undefined,
              updatedAt: now,
            };
            setFutureExpenses((prev) =>
              prev.map((f) => (f.id === updatedFe.id ? updatedFe : f))
            );
            if (user) {
              ops.push({
                kind: 'update',
                collectionName: 'futureExpenses',
                docId: updatedFe.id,
                data: buildFutureExpensePayload(user.userId, updatedFe, false),
              });
            }
          }
          if (target.linkedExpenseId) {
            const tx = transactions.find((t) => t.id === target.linkedExpenseId);
            if (tx) {
              const updatedTx: TransactionRecord = {
                ...tx,
                linkedDeliveryId: undefined,
                updatedAt: now,
              };
              setTransactions((prev) =>
                prev.map((t) => (t.id === updatedTx.id ? updatedTx : t))
              );
              if (user) {
                ops.push({
                  kind: 'update',
                  collectionName: 'transactions',
                  docId: updatedTx.id,
                  data: buildTransactionPayload(user.userId, updatedTx, false),
                });
              }
            }
          }
        }
      } else if (target?.linkedExpenseId) {
        if (alsoDeleteLinkedExpense) {
          setTransactions((prev) => prev.filter((t) => t.id !== target.linkedExpenseId));
          if (user) {
            ops.push({
              kind: 'delete',
              collectionName: 'transactions',
              docId: target.linkedExpenseId,
            });
          }
        } else {
          const tx = transactions.find((t) => t.id === target.linkedExpenseId);
          if (tx) {
            const updatedTx: TransactionRecord = {
              ...tx,
              linkedDeliveryId: undefined,
              updatedAt: now,
            };
            setTransactions((prev) =>
              prev.map((t) => (t.id === updatedTx.id ? updatedTx : t))
            );
            if (user) {
              ops.push({
                kind: 'update',
                collectionName: 'transactions',
                docId: updatedTx.id,
                data: buildTransactionPayload(user.userId, updatedTx, false),
              });
            }
          }
        }
      }

      if (user && ops.length > 0) {
        runCloudTask(commitCloudBatch(user.userId, ops));
      }
    },
    [user, deliveries, transactions, futureExpenses, runCloudTask]
  );

  // ---- Categories & Preferences ----

  const addCustomCategory = useCallback(
    (name: string, type: TransactionType): { ok: boolean; error?: string } => {
      const trimmed = name.trim();
      if (!trimmed) return { ok: false, error: 'Category name is required.' };
      const duplicate = categories.some(
        (c) => c.type === type && c.name.toLowerCase() === trimmed.toLowerCase()
      );
      if (duplicate) return { ok: false, error: 'This category already exists.' };

      const newCat: CategoryItem = {
        id: generateId('cat'),
        name: trimmed,
        type,
        isDefault: false,
      };
      setCustomCategories((prev) => [...prev, newCat]);
      if (user) {
        runCloudTask(saveCategoryToCloud(user.userId, newCat));
      }
      return { ok: true };
    },
    [user, categories, runCloudTask]
  );

  const deleteCustomCategory = useCallback(
    (id: string) => {
      const target = categories.find((c) => c.id === id);
      if (!target || target.isDefault) return;
      setCustomCategories((prev) => prev.filter((c) => c.id !== id));
      if (user) {
        runCloudTask(deleteCategoryFromCloud(user.userId, id));
      }
    },
    [user, categories, runCloudTask]
  );

  const setTheme = useCallback(
    (theme: ThemeMode) => {
      const next: AppPreferences = { ...preferences, theme };
      setPreferences(next);
      applyThemeToDom(theme);
      if (user) {
        runCloudTask(savePreferencesToCloud(user.userId, next));
      }
    },
    [user, preferences, runCloudTask]
  );

  const toggleTheme = useCallback(() => {
    setTheme(preferences.theme === 'dark' ? 'light' : 'dark');
  }, [preferences.theme, setTheme]);

  const setMonthlyBudget = useCallback(
    (centavos: number | null) => {
      const next: AppPreferences = { ...preferences, monthlyBudgetCentavos: centavos };
      setPreferences(next);
      if (user) {
        runCloudTask(savePreferencesToCloud(user.userId, next));
      }
    },
    [user, preferences, runCloudTask]
  );

  const importBackup = useCallback(
    (payload: AppBackupPayload, mode: 'merge' | 'replace') => {
      if (mode === 'replace') {
        const nextCustomCats = (payload.categories ?? []).filter((c) => !c.isDefault);
        const nextPrefs = payload.preferences;
        const nextFuture = payload.futureExpenses ?? [];

        if (user) {
          const ops: BatchWriteOperation[] = [
            ...transactions.map((t) => ({
              kind: 'delete' as const,
              collectionName: 'transactions' as const,
              docId: t.id,
            })),
            ...deliveries.map((d) => ({
              kind: 'delete' as const,
              collectionName: 'deliveries' as const,
              docId: d.id,
            })),
            ...futureExpenses.map((f) => ({
              kind: 'delete' as const,
              collectionName: 'futureExpenses' as const,
              docId: f.id,
            })),
            ...customCategories.map((c) => ({
              kind: 'delete' as const,
              collectionName: 'categories' as const,
              docId: c.id,
            })),
            ...payload.transactions.map((t) => ({
              kind: 'set' as const,
              collectionName: 'transactions' as const,
              docId: sanitizeFirestoreId(t.id, 'tx'),
              data: buildTransactionPayload(user.userId, t, true),
            })),
            ...payload.deliveries.map((d) => ({
              kind: 'set' as const,
              collectionName: 'deliveries' as const,
              docId: sanitizeFirestoreId(d.id, 'del'),
              data: buildDeliveryPayload(user.userId, d, true),
            })),
            ...nextFuture.map((f) => ({
              kind: 'set' as const,
              collectionName: 'futureExpenses' as const,
              docId: sanitizeFirestoreId(f.id, 'fexp'),
              data: buildFutureExpensePayload(user.userId, f, true),
            })),
            ...nextCustomCats.map((c) => ({
              kind: 'set' as const,
              collectionName: 'categories' as const,
              docId: sanitizeFirestoreId(c.id, 'cat'),
              data: buildCategoryPayload(user.userId, c, true),
            })),
          ];
          runCloudTask(
            commitCloudBatch(user.userId, ops).then(() => savePreferencesToCloud(user.userId, nextPrefs))
          );
        }

        setTransactions(payload.transactions);
        setDeliveries(payload.deliveries);
        setFutureExpenses(nextFuture);
        setCustomCategories(nextCustomCats);
        setPreferences(nextPrefs);
        return {
          addedTransactions: payload.transactions.length,
          addedDeliveries: payload.deliveries.length,
          addedFutureExpenses: nextFuture.length,
        };
      }

      const merged = mergeBackupData(
        { transactions, deliveries, futureExpenses, categories },
        payload
      );
      const existingTxIds = new Set(transactions.map((t) => t.id));
      const existingDelIds = new Set(deliveries.map((d) => d.id));
      const existingFeIds = new Set(futureExpenses.map((f) => f.id));
      const existingCatIds = new Set(customCategories.map((c) => c.id));
      const nextCustomCats = merged.categories.filter((c) => !c.isDefault);

      if (user) {
        const ops: BatchWriteOperation[] = [
          ...merged.transactions
            .filter((t) => !existingTxIds.has(t.id))
            .map((t) => ({
              kind: 'set' as const,
              collectionName: 'transactions' as const,
              docId: sanitizeFirestoreId(t.id, 'tx'),
              data: buildTransactionPayload(user.userId, t, true),
            })),
          ...merged.deliveries
            .filter((d) => !existingDelIds.has(d.id))
            .map((d) => ({
              kind: 'set' as const,
              collectionName: 'deliveries' as const,
              docId: sanitizeFirestoreId(d.id, 'del'),
              data: buildDeliveryPayload(user.userId, d, true),
            })),
          ...merged.futureExpenses
            .filter((f) => !existingFeIds.has(f.id))
            .map((f) => ({
              kind: 'set' as const,
              collectionName: 'futureExpenses' as const,
              docId: sanitizeFirestoreId(f.id, 'fexp'),
              data: buildFutureExpensePayload(user.userId, f, true),
            })),
          ...nextCustomCats
            .filter((c) => !existingCatIds.has(c.id))
            .map((c) => ({
              kind: 'set' as const,
              collectionName: 'categories' as const,
              docId: sanitizeFirestoreId(c.id, 'cat'),
              data: buildCategoryPayload(user.userId, c, true),
            })),
        ];
        if (ops.length > 0) {
          runCloudTask(commitCloudBatch(user.userId, ops));
        }
      }

      setTransactions(merged.transactions);
      setDeliveries(merged.deliveries);
      setFutureExpenses(merged.futureExpenses);
      setCustomCategories(nextCustomCats);
      return {
        addedTransactions: merged.addedTransactions,
        addedDeliveries: merged.addedDeliveries,
        addedFutureExpenses: merged.addedFutureExpenses,
      };
    },
    [user, transactions, deliveries, futureExpenses, categories, customCategories, runCloudTask]
  );

  const clearAllData = useCallback(() => {
    const nextPrefs: AppPreferences = {
      theme: preferences.theme,
      monthlyBudgetCentavos: null,
    };

    if (user) {
      const ops: BatchWriteOperation[] = [
        ...transactions.map((t) => ({
          kind: 'delete' as const,
          collectionName: 'transactions' as const,
          docId: t.id,
        })),
        ...deliveries.map((d) => ({
          kind: 'delete' as const,
          collectionName: 'deliveries' as const,
          docId: d.id,
        })),
        ...futureExpenses.map((f) => ({
          kind: 'delete' as const,
          collectionName: 'futureExpenses' as const,
          docId: f.id,
        })),
        ...customCategories.map((c) => ({
          kind: 'delete' as const,
          collectionName: 'categories' as const,
          docId: c.id,
        })),
      ];
      runCloudTask(
        commitCloudBatch(user.userId, ops).then(() => savePreferencesToCloud(user.userId, nextPrefs))
      );
    }

    setTransactions([]);
    setDeliveries([]);
    setFutureExpenses([]);
    setCustomCategories([]);
    setPreferences(nextPrefs);
  }, [
    user,
    preferences.theme,
    transactions,
    deliveries,
    futureExpenses,
    customCategories,
    runCloudTask,
  ]);

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense'),
    [categories]
  );
  const incomeCategories = useMemo(
    () => categories.filter((c) => c.type === 'income'),
    [categories]
  );

  const value = useMemo<FinanceContextValue>(
    () => ({
      authReady,
      user,
      isLoading,
      isSyncing,
      isOnline,
      syncError,
      clearSyncError,
      migrationNotice,
      clearMigrationNotice,
      pendingLocalMigration,
      confirmMergeLocalMigration,
      dismissLocalMigration,
      localBackupCount,
      loginWithUsername,
      registerWithUsername,
      signOutAccount,
      todayIso,
      transactions,
      deliveries,
      futureExpenses,
      categories,
      preferences,
      expenseCategories,
      incomeCategories,
      calcMode,
      setCalcMode,
      registerAmountTarget,
      unregisterAmountTarget,
      focusAmountTarget,
      applyCalculatorResultToTarget,
      addTransaction,
      updateTransaction,
      deleteTransaction,
      addFutureExpense,
      updateFutureExpense,
      markFutureExpenseAsPaid,
      markFutureExpenseAsUnpaid,
      cancelFutureExpense,
      reopenFutureExpense,
      deleteFutureExpense,
      addDelivery,
      updateDelivery,
      updateDeliveryStatus,
      deleteDelivery,
      addCustomCategory,
      deleteCustomCategory,
      toggleTheme,
      setTheme,
      setMonthlyBudget,
      importBackup,
      clearAllData,
    }),
    [
      authReady,
      user,
      isLoading,
      isSyncing,
      isOnline,
      syncError,
      clearSyncError,
      migrationNotice,
      clearMigrationNotice,
      pendingLocalMigration,
      confirmMergeLocalMigration,
      dismissLocalMigration,
      localBackupCount,
      loginWithUsername,
      registerWithUsername,
      signOutAccount,
      todayIso,
      transactions,
      deliveries,
      futureExpenses,
      categories,
      preferences,
      expenseCategories,
      incomeCategories,
      calcMode,
      setCalcMode,
      registerAmountTarget,
      unregisterAmountTarget,
      focusAmountTarget,
      applyCalculatorResultToTarget,
      addTransaction,
      updateTransaction,
      deleteTransaction,
      addFutureExpense,
      updateFutureExpense,
      markFutureExpenseAsPaid,
      markFutureExpenseAsUnpaid,
      cancelFutureExpense,
      reopenFutureExpense,
      deleteFutureExpense,
      addDelivery,
      updateDelivery,
      updateDeliveryStatus,
      deleteDelivery,
      addCustomCategory,
      deleteCustomCategory,
      toggleTheme,
      setTheme,
      setMonthlyBudget,
      importBackup,
      clearAllData,
    ]
  );

  return <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>;
}

export function useFinance(): FinanceContextValue {
  const ctx = useContext(FinanceContext);
  if (!ctx) throw new Error('useFinance must be used inside FinanceProvider');
  return ctx;
}
