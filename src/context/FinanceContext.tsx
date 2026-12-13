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
import { buildLinkedExpenseFromDelivery } from '../utils/deliveryLogic';
import {
  buildActualExpenseFromFutureExpense,
  buildFutureExpenseFromDelivery,
} from '../utils/futureExpenseLogic';
import { mergeBackupData } from '../utils/exportImport';
import { getManilaTodayISO } from '../utils/manilaDate';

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

const CALC_MODE_STORAGE_KEY = 'peso_ledger_calc_mode';

function readInitialCalcMode(): CalculatorWindowMode {
  try {
    const val = localStorage.getItem(CALC_MODE_STORAGE_KEY);
    if (val === 'expanded' || val === 'hidden' || val === 'minimized') return val;
  } catch {
    // Ignore
  }
  return 'minimized';
}

interface FinanceContextValue {
  isLoading: boolean;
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
  const [isLoading, setIsLoading] = useState(true);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryRecord[]>([]);
  const [futureExpenses, setFutureExpenses] = useState<FutureExpenseRecord[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>(() => buildDefaultCategories());
  const [preferences, setPreferences] = useState<AppPreferences>(() => ({
    theme: readCachedTheme(),
    monthlyBudgetCentavos: null,
  }));
  const [calcMode, setCalcModeState] = useState<CalculatorWindowMode>(() =>
    readInitialCalcMode()
  );

  const [todayIso, setTodayIso] = useState(() => getManilaTodayISO());

  // Amount target registry for Floating Calculator "Use Result"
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
      // Prefer highest priority target (e.g. open modal > page form), breaking ties by last focused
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
    const interval = setInterval(() => {
      const next = getManilaTodayISO();
      setTodayIso((prev) => (prev === next ? prev : next));
    }, 60_000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    let active = true;
    financeStorage.loadAll().then((loaded) => {
      if (!active) return;
      setTransactions(loaded.transactions);
      setDeliveries(loaded.deliveries);
      setFutureExpenses(loaded.futureExpenses);
      setCategories(loaded.categories);
      setPreferences(loaded.preferences);
      applyThemeToDom(loaded.preferences.theme);
      setIsLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const persistTransactions = useCallback((next: TransactionRecord[]) => {
    setTransactions(next);
    void financeStorage.saveTransactions(next);
  }, []);

  const persistDeliveries = useCallback((next: DeliveryRecord[]) => {
    setDeliveries(next);
    void financeStorage.saveDeliveries(next);
  }, []);

  const persistFutureExpenses = useCallback((next: FutureExpenseRecord[]) => {
    setFutureExpenses(next);
    void financeStorage.saveFutureExpenses(next);
  }, []);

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
      persistTransactions([record, ...transactions]);
      return record;
    },
    [transactions, persistTransactions]
  );

  const updateTransaction = useCallback(
    (id: string, input: Partial<TransactionInput>) => {
      const now = new Date().toISOString();
      const target = transactions.find((t) => t.id === id);
      const nextTransactions = transactions.map((tx) => {
        if (tx.id !== id) return tx;
        return {
          ...tx,
          ...input,
          description:
            input.description !== undefined ? input.description.trim() : tx.description,
          category: input.category !== undefined ? input.category.trim() : tx.category,
          notes: input.notes !== undefined ? input.notes.trim() : tx.notes,
          updatedAt: now,
        };
      });
      persistTransactions(nextTransactions);

      if (target?.linkedFutureExpenseId) {
        const nextFuture = futureExpenses.map((fe) =>
          fe.id === target.linkedFutureExpenseId
            ? {
                ...fe,
                actualAmountCentavos: input.amountCentavos ?? fe.actualAmountCentavos,
                actualPaymentDate: input.date ?? fe.actualPaymentDate,
                description:
                  input.description !== undefined ? input.description.trim() : fe.description,
                category: input.category !== undefined ? input.category.trim() : fe.category,
                updatedAt: now,
              }
            : fe
        );
        persistFutureExpenses(nextFuture);
      }
    },
    [transactions, futureExpenses, persistTransactions, persistFutureExpenses]
  );

  const deleteTransaction = useCallback(
    (id: string) => {
      const now = new Date().toISOString();
      const target = transactions.find((t) => t.id === id);
      const nextTransactions = transactions.filter((t) => t.id !== id);
      persistTransactions(nextTransactions);

      if (target?.linkedFutureExpenseId) {
        // Revert paid future expense back to Pending cleanly
        const nextFuture = futureExpenses.map((fe) =>
          fe.id === target.linkedFutureExpenseId
            ? {
                ...fe,
                status: 'Pending' as const,
                actualAmountCentavos: undefined,
                actualPaymentDate: undefined,
                linkedExpenseId: undefined,
                updatedAt: now,
              }
            : fe
        );
        persistFutureExpenses(nextFuture);
      }

      if (target?.linkedDeliveryId) {
        const nextDeliveries = deliveries.map((d) => {
          if (d.id !== target.linkedDeliveryId) return d;
          if (d.expenseLinkMode === 'future') {
            return { ...d, linkedExpenseId: undefined, updatedAt: now };
          }
          return {
            ...d,
            linkToExpense: false,
            expenseLinkMode: 'none' as const,
            linkedExpenseId: undefined,
            updatedAt: now,
          };
        });
        persistDeliveries(nextDeliveries);
      }
    },
    [
      transactions,
      deliveries,
      futureExpenses,
      persistTransactions,
      persistDeliveries,
      persistFutureExpenses,
    ]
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
      persistFutureExpenses([record, ...futureExpenses]);
      return record;
    },
    [futureExpenses, persistFutureExpenses]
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

      const nextFuture = futureExpenses.map((fe) => (fe.id === id ? updatedFe : fe));
      persistFutureExpenses(nextFuture);

      // Keep linked actual expense synchronized if already paid
      if (updatedFe.status === 'Paid' && updatedFe.linkedExpenseId) {
        const nextTransactions = transactions.map((tx) => {
          if (tx.id !== updatedFe.linkedExpenseId) return tx;
          return {
            ...tx,
            description: updatedFe.description,
            category: updatedFe.category,
            notes: updatedFe.notes,
            updatedAt: now,
          };
        });
        persistTransactions(nextTransactions);
      }
    },
    [futureExpenses, transactions, persistFutureExpenses, persistTransactions]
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

      // Prevent duplicate expense records by reusing existing linkedExpenseId if any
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

      const nextTransactions = existingLinkedTx
        ? transactions.map((t) => (t.id === existingLinkedTx.id ? actualTx : t))
        : [actualTx, ...transactions];

      const nextFuture = futureExpenses.map((fe) =>
        fe.id === id
          ? {
              ...fe,
              status: 'Paid' as const,
              actualAmountCentavos,
              actualPaymentDate,
              linkedExpenseId: expenseId,
              updatedAt: now,
            }
          : fe
      );

      persistFutureExpenses(nextFuture);
      persistTransactions(nextTransactions);

      if (target.linkedDeliveryId) {
        const nextDeliveries = deliveries.map((d) =>
          d.id === target.linkedDeliveryId
            ? { ...d, linkedExpenseId: expenseId, updatedAt: now }
            : d
        );
        persistDeliveries(nextDeliveries);
      }
    },
    [
      futureExpenses,
      transactions,
      deliveries,
      todayIso,
      persistFutureExpenses,
      persistTransactions,
      persistDeliveries,
    ]
  );

  const markFutureExpenseAsUnpaid = useCallback(
    (id: string) => {
      const target = futureExpenses.find((f) => f.id === id);
      if (!target) return;
      const now = new Date().toISOString();

      const nextTransactions = transactions.filter(
        (t) => t.id !== target.linkedExpenseId && t.linkedFutureExpenseId !== id
      );

      const nextFuture = futureExpenses.map((fe) =>
        fe.id === id
          ? {
              ...fe,
              status: 'Pending' as const,
              actualAmountCentavos: undefined,
              actualPaymentDate: undefined,
              linkedExpenseId: undefined,
              updatedAt: now,
            }
          : fe
      );

      persistFutureExpenses(nextFuture);
      persistTransactions(nextTransactions);

      if (target.linkedDeliveryId) {
        const nextDeliveries = deliveries.map((d) =>
          d.id === target.linkedDeliveryId
            ? { ...d, linkedExpenseId: undefined, updatedAt: now }
            : d
        );
        persistDeliveries(nextDeliveries);
      }
    },
    [
      futureExpenses,
      transactions,
      deliveries,
      persistFutureExpenses,
      persistTransactions,
      persistDeliveries,
    ]
  );

  const cancelFutureExpense = useCallback(
    (id: string) => {
      const target = futureExpenses.find((f) => f.id === id);
      if (!target) return;
      const now = new Date().toISOString();

      // If it was previously paid, remove its linked expense so cancelled != paid
      const nextTransactions = target.linkedExpenseId
        ? transactions.filter(
            (t) => t.id !== target.linkedExpenseId && t.linkedFutureExpenseId !== id
          )
        : transactions;

      const nextFuture = futureExpenses.map((fe) =>
        fe.id === id
          ? {
              ...fe,
              status: 'Cancelled' as const,
              actualAmountCentavos: undefined,
              actualPaymentDate: undefined,
              linkedExpenseId: undefined,
              updatedAt: now,
            }
          : fe
      );

      persistFutureExpenses(nextFuture);
      if (nextTransactions !== transactions) {
        persistTransactions(nextTransactions);
      }
    },
    [futureExpenses, transactions, persistFutureExpenses, persistTransactions]
  );

  const reopenFutureExpense = useCallback(
    (id: string) => {
      const now = new Date().toISOString();
      const nextFuture = futureExpenses.map((fe) =>
        fe.id === id ? { ...fe, status: 'Pending' as const, updatedAt: now } : fe
      );
      persistFutureExpenses(nextFuture);
    },
    [futureExpenses, persistFutureExpenses]
  );

  const deleteFutureExpense = useCallback(
    (id: string, alsoDeleteLinkedExpense: boolean) => {
      const target = futureExpenses.find((f) => f.id === id);
      const now = new Date().toISOString();
      const nextFuture = futureExpenses.filter((f) => f.id !== id);
      persistFutureExpenses(nextFuture);

      if (target?.linkedExpenseId) {
        if (alsoDeleteLinkedExpense) {
          persistTransactions(
            transactions.filter(
              (t) => t.id !== target.linkedExpenseId && t.linkedFutureExpenseId !== id
            )
          );
        } else {
          persistTransactions(
            transactions.map((t) =>
              t.id === target.linkedExpenseId
                ? { ...t, linkedFutureExpenseId: undefined, updatedAt: now }
                : t
            )
          );
        }
      }

      if (target?.linkedDeliveryId) {
        const nextDeliveries = deliveries.map((d) => {
          if (d.id !== target.linkedDeliveryId) return d;
          return {
            ...d,
            expenseLinkMode: d.linkedExpenseId && !alsoDeleteLinkedExpense ? ('actual' as const) : ('none' as const),
            linkToExpense: Boolean(d.linkedExpenseId && !alsoDeleteLinkedExpense),
            linkedFutureExpenseId: undefined,
            linkedExpenseId: alsoDeleteLinkedExpense ? undefined : d.linkedExpenseId,
            updatedAt: now,
          };
        });
        persistDeliveries(nextDeliveries);
      }
    },
    [
      futureExpenses,
      transactions,
      deliveries,
      persistFutureExpenses,
      persistTransactions,
      persistDeliveries,
    ]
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

      const nextDeliveries = [delivery, ...deliveries];
      persistDeliveries(nextDeliveries);

      if (mode === 'actual' && linkedExpenseId) {
        const linkedExpense = buildLinkedExpenseFromDelivery(delivery, linkedExpenseId);
        persistTransactions([linkedExpense, ...transactions]);
      } else if (mode === 'future' && linkedFutureExpenseId) {
        const linkedFuture = buildFutureExpenseFromDelivery(delivery, linkedFutureExpenseId);
        persistFutureExpenses([linkedFuture, ...futureExpenses]);
      }

      return delivery;
    },
    [
      deliveries,
      transactions,
      futureExpenses,
      persistDeliveries,
      persistTransactions,
      persistFutureExpenses,
    ]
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
        // Clean up any prior linked future expense if switching from future -> actual
        if (nextLinkedFutureExpenseId) {
          const oldFe = nextFutureExpenses.find((f) => f.id === nextLinkedFutureExpenseId);
          nextFutureExpenses = nextFutureExpenses.filter(
            (f) => f.id !== nextLinkedFutureExpenseId
          );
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
          const updatedTx = buildLinkedExpenseFromDelivery(
            mergedDelivery,
            existingLinkedTx.id,
            existingLinkedTx
          );
          nextTransactions = nextTransactions.map((t) =>
            t.id === existingLinkedTx.id ? { ...updatedTx, linkedFutureExpenseId: undefined } : t
          );
        } else {
          nextLinkedExpenseId = generateId('exp');
          const newTx = buildLinkedExpenseFromDelivery(mergedDelivery, nextLinkedExpenseId);
          nextTransactions = [newTx, ...nextTransactions];
        }
      } else if (nextMode === 'future') {
        // Clean up standalone actual expense if switching from actual -> future
        if (currentMode === 'actual' && nextLinkedExpenseId) {
          nextTransactions = nextTransactions.filter((t) => t.id !== nextLinkedExpenseId);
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
          // If that future expense was already marked Paid, keep its actual expense synced too
          if (existingFe.status === 'Paid' && existingFe.linkedExpenseId) {
            nextLinkedExpenseId = existingFe.linkedExpenseId;
            nextTransactions = nextTransactions.map((t) =>
              t.id === existingFe.linkedExpenseId
                ? {
                    ...t,
                    description: updatedFe.description,
                    notes: updatedFe.notes,
                    updatedAt: now,
                  }
                : t
            );
          }
        } else {
          nextLinkedFutureExpenseId = generateId('fexp');
          const newFe = buildFutureExpenseFromDelivery(
            mergedDelivery,
            nextLinkedFutureExpenseId
          );
          nextFutureExpenses = [newFe, ...nextFutureExpenses];
        }
      } else {
        // nextMode === 'none'
        if (nextLinkedExpenseId) {
          nextTransactions = nextTransactions.filter((t) => t.id !== nextLinkedExpenseId);
          nextLinkedExpenseId = undefined;
        }
        if (nextLinkedFutureExpenseId) {
          const oldFe = nextFutureExpenses.find((f) => f.id === nextLinkedFutureExpenseId);
          if (oldFe?.linkedExpenseId) {
            nextTransactions = nextTransactions.filter((t) => t.id !== oldFe.linkedExpenseId);
          }
          nextFutureExpenses = nextFutureExpenses.filter(
            (f) => f.id !== nextLinkedFutureExpenseId
          );
          nextLinkedFutureExpenseId = undefined;
        }
      }

      const finalDelivery: DeliveryRecord = {
        ...mergedDelivery,
        linkedExpenseId: nextLinkedExpenseId,
        linkedFutureExpenseId: nextLinkedFutureExpenseId,
      };

      const nextDeliveries = deliveries.map((d) => (d.id === id ? finalDelivery : d));
      persistDeliveries(nextDeliveries);
      persistTransactions(nextTransactions);
      persistFutureExpenses(nextFutureExpenses);
    },
    [
      deliveries,
      transactions,
      futureExpenses,
      persistDeliveries,
      persistTransactions,
      persistFutureExpenses,
    ]
  );

  const updateDeliveryStatus = useCallback(
    (id: string, status: DeliveryStatus) => {
      const existing = deliveries.find((d) => d.id === id);
      if (!existing) return;
      const actualDeliveryDate =
        status === 'Delivered'
          ? existing.actualDeliveryDate || todayIso
          : existing.actualDeliveryDate;
      // Do NOT automatically mark a linked future expense as paid when parcel arrives.
      updateDelivery(id, { status, actualDeliveryDate });
    },
    [deliveries, todayIso, updateDelivery]
  );

  const deleteDelivery = useCallback(
    (id: string, alsoDeleteLinkedExpense: boolean) => {
      const target = deliveries.find((d) => d.id === id);
      const now = new Date().toISOString();
      const nextDeliveries = deliveries.filter((d) => d.id !== id);
      persistDeliveries(nextDeliveries);

      if (target?.linkedFutureExpenseId) {
        if (alsoDeleteLinkedExpense) {
          const fe = futureExpenses.find((f) => f.id === target.linkedFutureExpenseId);
          persistFutureExpenses(
            futureExpenses.filter((f) => f.id !== target.linkedFutureExpenseId)
          );
          if (fe?.linkedExpenseId || target.linkedExpenseId) {
            persistTransactions(
              transactions.filter(
                (t) =>
                  t.id !== fe?.linkedExpenseId &&
                  t.id !== target.linkedExpenseId &&
                  t.linkedDeliveryId !== id
              )
            );
          }
        } else {
          persistFutureExpenses(
            futureExpenses.map((f) =>
              f.id === target.linkedFutureExpenseId
                ? { ...f, linkedDeliveryId: undefined, updatedAt: now }
                : f
            )
          );
          if (target.linkedExpenseId) {
            persistTransactions(
              transactions.map((t) =>
                t.id === target.linkedExpenseId
                  ? { ...t, linkedDeliveryId: undefined, updatedAt: now }
                  : t
              )
            );
          }
        }
        return;
      }

      if (target?.linkedExpenseId) {
        if (alsoDeleteLinkedExpense) {
          persistTransactions(transactions.filter((t) => t.id !== target.linkedExpenseId));
        } else {
          persistTransactions(
            transactions.map((t) =>
              t.id === target.linkedExpenseId ? { ...t, linkedDeliveryId: undefined } : t
            )
          );
        }
      }
    },
    [
      deliveries,
      transactions,
      futureExpenses,
      persistDeliveries,
      persistTransactions,
      persistFutureExpenses,
    ]
  );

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
      const next = [...categories, newCat];
      setCategories(next);
      void financeStorage.saveCategories(next);
      return { ok: true };
    },
    [categories]
  );

  const deleteCustomCategory = useCallback(
    (id: string) => {
      const target = categories.find((c) => c.id === id);
      if (!target || target.isDefault) return;
      const next = categories.filter((c) => c.id !== id);
      setCategories(next);
      void financeStorage.saveCategories(next);
    },
    [categories]
  );

  const setTheme = useCallback(
    (theme: ThemeMode) => {
      const next: AppPreferences = { ...preferences, theme };
      setPreferences(next);
      void financeStorage.savePreferences(next);
    },
    [preferences]
  );

  const toggleTheme = useCallback(() => {
    setTheme(preferences.theme === 'dark' ? 'light' : 'dark');
  }, [preferences.theme, setTheme]);

  const setMonthlyBudget = useCallback(
    (centavos: number | null) => {
      const next: AppPreferences = { ...preferences, monthlyBudgetCentavos: centavos };
      setPreferences(next);
      void financeStorage.savePreferences(next);
    },
    [preferences]
  );

  const importBackup = useCallback(
    (payload: AppBackupPayload, mode: 'merge' | 'replace') => {
      if (mode === 'replace') {
        const nextCategories =
          payload.categories.length > 0 ? payload.categories : buildDefaultCategories();
        const nextPrefs = payload.preferences;
        const nextFuture = payload.futureExpenses ?? [];
        setTransactions(payload.transactions);
        setDeliveries(payload.deliveries);
        setFutureExpenses(nextFuture);
        setCategories(nextCategories);
        setPreferences(nextPrefs);
        void financeStorage.saveAll({
          transactions: payload.transactions,
          deliveries: payload.deliveries,
          futureExpenses: nextFuture,
          categories: nextCategories,
          preferences: nextPrefs,
        });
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
      setTransactions(merged.transactions);
      setDeliveries(merged.deliveries);
      setFutureExpenses(merged.futureExpenses);
      setCategories(merged.categories);
      void financeStorage.saveAll({
        transactions: merged.transactions,
        deliveries: merged.deliveries,
        futureExpenses: merged.futureExpenses,
        categories: merged.categories,
        preferences,
      });
      return {
        addedTransactions: merged.addedTransactions,
        addedDeliveries: merged.addedDeliveries,
        addedFutureExpenses: merged.addedFutureExpenses,
      };
    },
    [transactions, deliveries, futureExpenses, categories, preferences]
  );

  const clearAllData = useCallback(() => {
    const defaultCats = buildDefaultCategories();
    const nextPrefs: AppPreferences = {
      theme: preferences.theme,
      monthlyBudgetCentavos: null,
    };
    setTransactions([]);
    setDeliveries([]);
    setFutureExpenses([]);
    setCategories(defaultCats);
    setPreferences(nextPrefs);
    void financeStorage.saveAll({
      transactions: [],
      deliveries: [],
      futureExpenses: [],
      categories: defaultCats,
      preferences: nextPrefs,
    });
  }, [preferences.theme]);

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
      isLoading,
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
      isLoading,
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
