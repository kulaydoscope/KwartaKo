import type { User } from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import type {
  AppPreferences,
  CategoryItem,
  DeliveryRecord,
  FutureExpenseRecord,
  ThemeMode,
  TransactionRecord,
} from '../types/finance';
import { isValidISODate } from '../utils/manilaDate';
import { OperationType, db, handleFirestoreError } from './firebase';

const MAX_CENTAVOS = 100_000_000_000;
const QUERY_LIMIT = 1000;
const BATCH_CHUNK_SIZE = 400;

export function sanitizeFirestoreId(raw: string, fallbackPrefix = 'rec'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  if (cleaned.length >= 1) return cleaned;
  return `${fallbackPrefix}_${Date.now()}`;
}

function clampString(val: string | undefined, maxLen: number, fallback = ''): string {
  const trimmed = (val ?? '').trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

function clampCentavos(val: number): number {
  const rounded = Math.round(val);
  if (!Number.isFinite(rounded) || rounded <= 0) return 1;
  return Math.min(rounded, MAX_CENTAVOS);
}

function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && val) return val;
  return new Date().toISOString();
}

export async function ensureUserProfile(user: User): Promise<void> {
  const uid = sanitizeFirestoreId(user.uid, 'user');
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  try {
    const snap = await getDoc(userRef);
    const email = clampString(user.email ?? '', 320, '');
    const displayName = clampString(
      user.displayName ?? (email ? email.split('@')[0] : 'KwartaKo User'),
      120,
      'KwartaKo User'
    );

    if (!snap.exists()) {
      await setDoc(userRef, {
        uid,
        email,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = snap.data() as DocumentData;
      if (existing.email !== email || existing.displayName !== displayName) {
        await updateDoc(userRef, {
          email,
          displayName,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export function buildTransactionPayload(
  uid: string,
  tx: TransactionRecord,
  isCreate: boolean
): Record<string, unknown> {
  const id = sanitizeFirestoreId(tx.id, tx.type === 'income' ? 'inc' : 'exp');
  const payload: Record<string, unknown> = {
    id,
    ownerId: uid,
    type: tx.type,
    description: clampString(tx.description, 240, 'Untitled'),
    amountCentavos: clampCentavos(tx.amountCentavos),
    date: isValidISODate(tx.date) ? tx.date : '2026-01-01',
    category: clampString(tx.category, 80, 'Other'),
    notes: clampString(tx.notes, 1000, ''),
    updatedAt: serverTimestamp(),
  };

  if (isCreate) {
    payload.createdAt = serverTimestamp();
    if (tx.linkedDeliveryId) {
      payload.linkedDeliveryId = sanitizeFirestoreId(tx.linkedDeliveryId, 'del');
    }
    if (tx.linkedFutureExpenseId) {
      payload.linkedFutureExpenseId = sanitizeFirestoreId(tx.linkedFutureExpenseId, 'fexp');
    }
  } else {
    payload.linkedDeliveryId = tx.linkedDeliveryId
      ? sanitizeFirestoreId(tx.linkedDeliveryId, 'del')
      : deleteField();
    payload.linkedFutureExpenseId = tx.linkedFutureExpenseId
      ? sanitizeFirestoreId(tx.linkedFutureExpenseId, 'fexp')
      : deleteField();
  }

  return payload;
}

export function buildFutureExpensePayload(
  uid: string,
  fe: FutureExpenseRecord,
  isCreate: boolean
): Record<string, unknown> {
  const id = sanitizeFirestoreId(fe.id, 'fexp');
  const payload: Record<string, unknown> = {
    id,
    ownerId: uid,
    description: clampString(fe.description, 240, 'Upcoming Expense'),
    expectedAmountCentavos: clampCentavos(fe.expectedAmountCentavos),
    expectedPaymentDate: isValidISODate(fe.expectedPaymentDate)
      ? fe.expectedPaymentDate
      : '2026-01-01',
    category: clampString(fe.category, 80, 'Other'),
    notes: clampString(fe.notes, 1000, ''),
    status: fe.status,
    updatedAt: serverTimestamp(),
  };

  if (isCreate) {
    payload.createdAt = serverTimestamp();
    if (fe.actualAmountCentavos && fe.actualAmountCentavos > 0) {
      payload.actualAmountCentavos = clampCentavos(fe.actualAmountCentavos);
    }
    if (fe.actualPaymentDate && isValidISODate(fe.actualPaymentDate)) {
      payload.actualPaymentDate = fe.actualPaymentDate;
    }
    if (fe.linkedExpenseId) {
      payload.linkedExpenseId = sanitizeFirestoreId(fe.linkedExpenseId, 'exp');
    }
    if (fe.linkedDeliveryId) {
      payload.linkedDeliveryId = sanitizeFirestoreId(fe.linkedDeliveryId, 'del');
    }
  } else {
    payload.actualAmountCentavos =
      fe.actualAmountCentavos && fe.actualAmountCentavos > 0
        ? clampCentavos(fe.actualAmountCentavos)
        : deleteField();
    payload.actualPaymentDate =
      fe.actualPaymentDate && isValidISODate(fe.actualPaymentDate)
        ? fe.actualPaymentDate
        : deleteField();
    payload.linkedExpenseId = fe.linkedExpenseId
      ? sanitizeFirestoreId(fe.linkedExpenseId, 'exp')
      : deleteField();
    payload.linkedDeliveryId = fe.linkedDeliveryId
      ? sanitizeFirestoreId(fe.linkedDeliveryId, 'del')
      : deleteField();
  }

  return payload;
}

export function buildDeliveryPayload(
  uid: string,
  d: DeliveryRecord,
  isCreate: boolean
): Record<string, unknown> {
  const id = sanitizeFirestoreId(d.id, 'del');
  const mode = d.expenseLinkMode ?? (d.linkToExpense ? 'actual' : 'none');
  const payload: Record<string, unknown> = {
    id,
    ownerId: uid,
    itemName: clampString(d.itemName, 240, 'Shopee Item'),
    amountCentavos: clampCentavos(d.amountCentavos),
    orderDate: isValidISODate(d.orderDate) ? d.orderDate : '2026-01-01',
    expectedDeliveryDate: isValidISODate(d.expectedDeliveryDate)
      ? d.expectedDeliveryDate
      : '2026-01-01',
    status: d.status,
    notes: clampString(d.notes, 1000, ''),
    linkToExpense: Boolean(d.linkToExpense),
    expenseLinkMode: mode,
    updatedAt: serverTimestamp(),
  };

  if (isCreate) {
    payload.provider = clampString(d.provider, 64, 'manual');
    payload.createdAt = serverTimestamp();
    if (d.actualDeliveryDate && isValidISODate(d.actualDeliveryDate)) {
      payload.actualDeliveryDate = d.actualDeliveryDate;
    }
    if (d.trackingNumber && d.trackingNumber.trim()) {
      payload.trackingNumber = clampString(d.trackingNumber, 120);
    }
    if (d.linkedExpenseId) {
      payload.linkedExpenseId = sanitizeFirestoreId(d.linkedExpenseId, 'exp');
    }
    if (d.linkedFutureExpenseId) {
      payload.linkedFutureExpenseId = sanitizeFirestoreId(d.linkedFutureExpenseId, 'fexp');
    }
  } else {
    payload.actualDeliveryDate =
      d.actualDeliveryDate && isValidISODate(d.actualDeliveryDate)
        ? d.actualDeliveryDate
        : deleteField();
    payload.trackingNumber =
      d.trackingNumber && d.trackingNumber.trim()
        ? clampString(d.trackingNumber, 120)
        : deleteField();
    payload.linkedExpenseId = d.linkedExpenseId
      ? sanitizeFirestoreId(d.linkedExpenseId, 'exp')
      : deleteField();
    payload.linkedFutureExpenseId = d.linkedFutureExpenseId
      ? sanitizeFirestoreId(d.linkedFutureExpenseId, 'fexp')
      : deleteField();
  }

  return payload;
}

export function buildCategoryPayload(
  uid: string,
  cat: CategoryItem,
  isCreate: boolean
): Record<string, unknown> {
  const id = sanitizeFirestoreId(cat.id, 'cat');
  const payload: Record<string, unknown> = {
    id,
    ownerId: uid,
    name: clampString(cat.name, 80, 'Custom'),
    type: cat.type,
    isDefault: Boolean(cat.isDefault),
    updatedAt: serverTimestamp(),
  };
  if (isCreate) {
    payload.createdAt = serverTimestamp();
  }
  return payload;
}

function docToTransaction(id: string, data: DocumentData): TransactionRecord {
  return {
    id,
    type: data.type === 'income' ? 'income' : 'expense',
    description: typeof data.description === 'string' ? data.description : 'Untitled',
    amountCentavos: typeof data.amountCentavos === 'number' ? data.amountCentavos : 0,
    date: typeof data.date === 'string' ? data.date : '2026-01-01',
    category: typeof data.category === 'string' ? data.category : 'Other',
    notes: typeof data.notes === 'string' ? data.notes : '',
    linkedDeliveryId:
      typeof data.linkedDeliveryId === 'string' ? data.linkedDeliveryId : undefined,
    linkedFutureExpenseId:
      typeof data.linkedFutureExpenseId === 'string' ? data.linkedFutureExpenseId : undefined,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function docToFutureExpense(id: string, data: DocumentData): FutureExpenseRecord {
  return {
    id,
    description: typeof data.description === 'string' ? data.description : 'Upcoming Expense',
    expectedAmountCentavos:
      typeof data.expectedAmountCentavos === 'number' ? data.expectedAmountCentavos : 0,
    expectedPaymentDate:
      typeof data.expectedPaymentDate === 'string' ? data.expectedPaymentDate : '2026-01-01',
    category: typeof data.category === 'string' ? data.category : 'Other',
    notes: typeof data.notes === 'string' ? data.notes : '',
    status:
      data.status === 'Paid' || data.status === 'Cancelled' ? data.status : 'Pending',
    actualAmountCentavos:
      typeof data.actualAmountCentavos === 'number' ? data.actualAmountCentavos : undefined,
    actualPaymentDate:
      typeof data.actualPaymentDate === 'string' ? data.actualPaymentDate : undefined,
    linkedExpenseId:
      typeof data.linkedExpenseId === 'string' ? data.linkedExpenseId : undefined,
    linkedDeliveryId:
      typeof data.linkedDeliveryId === 'string' ? data.linkedDeliveryId : undefined,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function docToDelivery(id: string, data: DocumentData): DeliveryRecord {
  return {
    id,
    itemName: typeof data.itemName === 'string' ? data.itemName : 'Shopee Item',
    amountCentavos: typeof data.amountCentavos === 'number' ? data.amountCentavos : 0,
    orderDate: typeof data.orderDate === 'string' ? data.orderDate : '2026-01-01',
    expectedDeliveryDate:
      typeof data.expectedDeliveryDate === 'string' ? data.expectedDeliveryDate : '2026-01-01',
    actualDeliveryDate:
      typeof data.actualDeliveryDate === 'string' ? data.actualDeliveryDate : undefined,
    status: data.status ?? 'Ordered',
    trackingNumber: typeof data.trackingNumber === 'string' ? data.trackingNumber : undefined,
    notes: typeof data.notes === 'string' ? data.notes : '',
    linkToExpense: Boolean(data.linkToExpense),
    expenseLinkMode:
      data.expenseLinkMode === 'future' || data.expenseLinkMode === 'actual'
        ? data.expenseLinkMode
        : 'none',
    linkedExpenseId:
      typeof data.linkedExpenseId === 'string' ? data.linkedExpenseId : undefined,
    linkedFutureExpenseId:
      typeof data.linkedFutureExpenseId === 'string' ? data.linkedFutureExpenseId : undefined,
    provider: typeof data.provider === 'string' ? data.provider : 'manual',
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function docToCategory(id: string, data: DocumentData): CategoryItem {
  return {
    id,
    name: typeof data.name === 'string' ? data.name : 'Custom',
    type: data.type === 'income' ? 'income' : 'expense',
    isDefault: Boolean(data.isDefault),
  };
}

export interface CloudSyncCallbacks {
  onTransactions: (items: TransactionRecord[], pendingWrites: boolean) => void;
  onFutureExpenses: (items: FutureExpenseRecord[], pendingWrites: boolean) => void;
  onDeliveries: (items: DeliveryRecord[], pendingWrites: boolean) => void;
  onCustomCategories: (items: CategoryItem[], pendingWrites: boolean) => void;
  onPreferences: (prefs: Partial<AppPreferences> | null, pendingWrites: boolean) => void;
  onError: (err: Error) => void;
}

export function subscribeToUserCloudData(
  uid: string,
  callbacks: CloudSyncCallbacks
): () => void {
  const txPath = `users/${uid}/transactions`;
  const fePath = `users/${uid}/futureExpenses`;
  const delPath = `users/${uid}/deliveries`;
  const catPath = `users/${uid}/categories`;
  const prefPath = `users/${uid}/preferences/app`;

  const unsubTx = onSnapshot(
    query(collection(db, 'users', uid, 'transactions'), where('ownerId', '==', uid), limit(QUERY_LIMIT)),
    (snap) => {
      const items = snap.docs
        .map((d) => docToTransaction(d.id, d.data({ serverTimestamps: 'estimate' })))
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
      callbacks.onTransactions(items, snap.metadata.hasPendingWrites);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, txPath);
      } catch (wrapped) {
        callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  const unsubFe = onSnapshot(
    query(collection(db, 'users', uid, 'futureExpenses'), where('ownerId', '==', uid), limit(QUERY_LIMIT)),
    (snap) => {
      const items = snap.docs
        .map((d) => docToFutureExpense(d.id, d.data({ serverTimestamps: 'estimate' })))
        .sort(
          (a, b) =>
            a.expectedPaymentDate.localeCompare(b.expectedPaymentDate) ||
            b.createdAt.localeCompare(a.createdAt)
        );
      callbacks.onFutureExpenses(items, snap.metadata.hasPendingWrites);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, fePath);
      } catch (wrapped) {
        callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  const unsubDel = onSnapshot(
    query(collection(db, 'users', uid, 'deliveries'), where('ownerId', '==', uid), limit(QUERY_LIMIT)),
    (snap) => {
      const items = snap.docs
        .map((d) => docToDelivery(d.id, d.data({ serverTimestamps: 'estimate' })))
        .sort((a, b) => a.expectedDeliveryDate.localeCompare(b.expectedDeliveryDate));
      callbacks.onDeliveries(items, snap.metadata.hasPendingWrites);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, delPath);
      } catch (wrapped) {
        callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  const unsubCat = onSnapshot(
    query(collection(db, 'users', uid, 'categories'), where('ownerId', '==', uid), limit(200)),
    (snap) => {
      const items = snap.docs.map((d) =>
        docToCategory(d.id, d.data({ serverTimestamps: 'estimate' }))
      );
      callbacks.onCustomCategories(items, snap.metadata.hasPendingWrites);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, catPath);
      } catch (wrapped) {
        callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  const unsubPref = onSnapshot(
    doc(db, 'users', uid, 'preferences', 'app'),
    (snap) => {
      if (!snap.exists()) {
        callbacks.onPreferences(null, snap.metadata.hasPendingWrites);
        return;
      }
      const data = snap.data();
      const theme: ThemeMode =
        data.theme === 'dark' || data.theme === 'black' || data.theme === 'light'
          ? data.theme
          : 'light';
      const monthlyBudgetCentavos =
        typeof data.monthlyBudgetCentavos === 'number' && data.monthlyBudgetCentavos > 0
          ? data.monthlyBudgetCentavos
          : null;
      callbacks.onPreferences({ theme, monthlyBudgetCentavos }, snap.metadata.hasPendingWrites);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, prefPath);
      } catch (wrapped) {
        callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  return () => {
    unsubTx();
    unsubFe();
    unsubDel();
    unsubCat();
    unsubPref();
  };
}

export async function saveTransactionToCloud(
  uid: string,
  tx: TransactionRecord,
  isCreate: boolean
): Promise<void> {
  const id = sanitizeFirestoreId(tx.id, tx.type === 'income' ? 'inc' : 'exp');
  const path = `users/${uid}/transactions/${id}`;
  try {
    const ref = doc(db, 'users', uid, 'transactions', id);
    if (isCreate) {
      await setDoc(ref, buildTransactionPayload(uid, tx, true));
    } else {
      await updateDoc(ref, buildTransactionPayload(uid, tx, false));
    }
  } catch (error) {
    handleFirestoreError(error, isCreate ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteTransactionFromCloud(uid: string, txId: string): Promise<void> {
  const id = sanitizeFirestoreId(txId, 'tx');
  const path = `users/${uid}/transactions/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'transactions', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveFutureExpenseToCloud(
  uid: string,
  fe: FutureExpenseRecord,
  isCreate: boolean
): Promise<void> {
  const id = sanitizeFirestoreId(fe.id, 'fexp');
  const path = `users/${uid}/futureExpenses/${id}`;
  try {
    const ref = doc(db, 'users', uid, 'futureExpenses', id);
    if (isCreate) {
      await setDoc(ref, buildFutureExpensePayload(uid, fe, true));
    } else {
      await updateDoc(ref, buildFutureExpensePayload(uid, fe, false));
    }
  } catch (error) {
    handleFirestoreError(error, isCreate ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteFutureExpenseFromCloud(uid: string, feId: string): Promise<void> {
  const id = sanitizeFirestoreId(feId, 'fexp');
  const path = `users/${uid}/futureExpenses/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'futureExpenses', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveDeliveryToCloud(
  uid: string,
  delivery: DeliveryRecord,
  isCreate: boolean
): Promise<void> {
  const id = sanitizeFirestoreId(delivery.id, 'del');
  const path = `users/${uid}/deliveries/${id}`;
  try {
    const ref = doc(db, 'users', uid, 'deliveries', id);
    if (isCreate) {
      await setDoc(ref, buildDeliveryPayload(uid, delivery, true));
    } else {
      await updateDoc(ref, buildDeliveryPayload(uid, delivery, false));
    }
  } catch (error) {
    handleFirestoreError(error, isCreate ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteDeliveryFromCloud(uid: string, delId: string): Promise<void> {
  const id = sanitizeFirestoreId(delId, 'del');
  const path = `users/${uid}/deliveries/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'deliveries', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveCategoryToCloud(uid: string, cat: CategoryItem): Promise<void> {
  const id = sanitizeFirestoreId(cat.id, 'cat');
  const path = `users/${uid}/categories/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'categories', id), buildCategoryPayload(uid, cat, true));
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCategoryFromCloud(uid: string, catId: string): Promise<void> {
  const id = sanitizeFirestoreId(catId, 'cat');
  const path = `users/${uid}/categories/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'categories', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function savePreferencesToCloud(
  uid: string,
  prefs: AppPreferences
): Promise<void> {
  const path = `users/${uid}/preferences/app`;
  const ref = doc(db, 'users', uid, 'preferences', 'app');
  try {
    const snap = await getDoc(ref);
    const budgetVal =
      prefs.monthlyBudgetCentavos && prefs.monthlyBudgetCentavos > 0
        ? clampCentavos(prefs.monthlyBudgetCentavos)
        : null;

    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        theme: prefs.theme,
        monthlyBudgetCentavos: budgetVal,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        theme: prefs.theme,
        monthlyBudgetCentavos: budgetVal,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface BatchWriteOperation {
  kind: 'set' | 'update' | 'delete';
  collectionName: 'transactions' | 'futureExpenses' | 'deliveries' | 'categories' | 'preferences';
  docId: string;
  data?: Record<string, unknown>;
}

export async function commitCloudBatch(
  uid: string,
  ops: BatchWriteOperation[]
): Promise<void> {
  if (ops.length === 0) return;

  for (let i = 0; i < ops.length; i += BATCH_CHUNK_SIZE) {
    const chunk = ops.slice(i, i + BATCH_CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const op of chunk) {
      const ref = doc(db, 'users', uid, op.collectionName, sanitizeFirestoreId(op.docId));
      if (op.kind === 'set' && op.data) {
        batch.set(ref, op.data);
      } else if (op.kind === 'update' && op.data) {
        batch.update(ref, op.data);
      } else if (op.kind === 'delete') {
        batch.delete(ref);
      }
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.WRITE,
        `users/${uid}/${chunk[0]?.collectionName ?? 'batch'}`
      );
    }
  }
}

export interface LocalMigrationData {
  transactions: TransactionRecord[];
  futureExpenses: FutureExpenseRecord[];
  deliveries: DeliveryRecord[];
  customCategories: CategoryItem[];
  preferences: AppPreferences;
}

export async function migrateLocalDataToCloud(
  uid: string,
  localData: LocalMigrationData,
  existingCloud: {
    transactionIds: Set<string>;
    futureExpenseIds: Set<string>;
    deliveryIds: Set<string>;
    categoryIds: Set<string>;
    hasPreferencesDoc: boolean;
  }
): Promise<{
  migratedTransactions: number;
  migratedFutureExpenses: number;
  migratedDeliveries: number;
  migratedCategories: number;
}> {
  const ops: BatchWriteOperation[] = [];
  let migratedTransactions = 0;
  let migratedFutureExpenses = 0;
  let migratedDeliveries = 0;
  let migratedCategories = 0;

  for (const tx of localData.transactions) {
    const id = sanitizeFirestoreId(tx.id, tx.type === 'income' ? 'inc' : 'exp');
    if (existingCloud.transactionIds.has(id)) continue;
    ops.push({
      kind: 'set',
      collectionName: 'transactions',
      docId: id,
      data: buildTransactionPayload(uid, { ...tx, id }, true),
    });
    migratedTransactions += 1;
  }

  for (const fe of localData.futureExpenses) {
    const id = sanitizeFirestoreId(fe.id, 'fexp');
    if (existingCloud.futureExpenseIds.has(id)) continue;
    ops.push({
      kind: 'set',
      collectionName: 'futureExpenses',
      docId: id,
      data: buildFutureExpensePayload(uid, { ...fe, id }, true),
    });
    migratedFutureExpenses += 1;
  }

  for (const del of localData.deliveries) {
    const id = sanitizeFirestoreId(del.id, 'del');
    if (existingCloud.deliveryIds.has(id)) continue;
    ops.push({
      kind: 'set',
      collectionName: 'deliveries',
      docId: id,
      data: buildDeliveryPayload(uid, { ...del, id }, true),
    });
    migratedDeliveries += 1;
  }

  for (const cat of localData.customCategories) {
    if (cat.isDefault) continue;
    const id = sanitizeFirestoreId(cat.id, 'cat');
    if (existingCloud.categoryIds.has(id)) continue;
    ops.push({
      kind: 'set',
      collectionName: 'categories',
      docId: id,
      data: buildCategoryPayload(uid, { ...cat, id }, true),
    });
    migratedCategories += 1;
  }

  if (
    !existingCloud.hasPreferencesDoc &&
    localData.preferences.monthlyBudgetCentavos &&
    localData.preferences.monthlyBudgetCentavos > 0
  ) {
    ops.push({
      kind: 'set',
      collectionName: 'preferences',
      docId: 'app',
      data: {
        ownerId: uid,
        theme: localData.preferences.theme,
        monthlyBudgetCentavos: clampCentavos(localData.preferences.monthlyBudgetCentavos),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    });
  }

  if (ops.length > 0) {
    await commitCloudBatch(uid, ops);
  }

  return {
    migratedTransactions,
    migratedFutureExpenses,
    migratedDeliveries,
    migratedCategories,
  };
}
