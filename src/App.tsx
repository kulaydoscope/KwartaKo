import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, CloudUpload, X } from 'lucide-react';
import { FinanceProvider, useFinance } from './context/FinanceContext';
import type { NavSection, TransactionRecord, TransactionType } from './types/finance';
import { Layout } from './components/Layout';
import { QuickAddModal } from './components/QuickAddModal';
import { DashboardView } from './components/DashboardView';
import { IncomeView } from './components/IncomeView';
import { ExpensesView } from './components/ExpensesView';
import { FutureExpensesView } from './components/FutureExpensesView';
import { TransactionsView } from './components/TransactionsView';
import { DeliveryTrackerView } from './components/DeliveryTrackerView';
import { ReportsBudgetView } from './components/ReportsBudgetView';
import { SettingsView } from './components/SettingsView';
import { FloatingCalculator } from './components/FloatingCalculator';
import { AuthView } from './components/AuthView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ConfirmModal } from './components/ConfirmModal';
import { KwartaKoLogo } from './components/KwartaKoLogo';

function AppShell() {
  const {
    authReady,
    user,
    isLoading,
    syncError,
    clearSyncError,
    migrationNotice,
    clearMigrationNotice,
    pendingLocalMigration,
    confirmMergeLocalMigration,
    dismissLocalMigration,
  } = useFinance();
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddType, setQuickAddType] = useState<TransactionType>('expense');
  const [editingTransaction, setEditingTransaction] = useState<TransactionRecord | null>(null);
  const [editingFutureExpenseId, setEditingFutureExpenseId] = useState<string | null>(null);
  const [migratingBusy, setMigratingBusy] = useState(false);

  const handleOpenQuickAdd = (defaultType: TransactionType = 'expense') => {
    setEditingTransaction(null);
    setQuickAddType(defaultType);
    setQuickAddOpen(true);
  };

  const handleEditTransaction = (tx: TransactionRecord) => {
    setEditingTransaction(tx);
    setQuickAddType(tx.type);
    setQuickAddOpen(true);
  };

  const handleEditFutureExpense = (futureExpenseId: string) => {
    setEditingFutureExpenseId(futureExpenseId);
    setActiveSection('future-expenses');
  };

  if (!authReady) {
    return (
      <div
        className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-6 gap-4"
        aria-busy="true"
        aria-label="Checking authentication state"
      >
        <KwartaKoLogo />
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Connecting to your KwartaKo account...
        </p>
      </div>
    );
  }

  if (!user) {
    return <AuthView />;
  }

  return (
    <Layout
      activeSection={activeSection}
      onNavigate={setActiveSection}
      onOpenQuickAdd={handleOpenQuickAdd}
    >
      {syncError && (
        <div
          role="alert"
          className="mb-4 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 flex items-start justify-between gap-3 text-xs sm:text-sm text-red-700 dark:text-red-300"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{syncError}</span>
          </div>
          <button
            type="button"
            onClick={clearSyncError}
            aria-label="Dismiss sync error"
            className="p-1 rounded-md hover:bg-red-100 dark:hover:bg-red-900/50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {migrationNotice && (
        <div
          role="status"
          className="mb-4 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/70 flex items-start justify-between gap-3 text-xs sm:text-sm text-emerald-800 dark:text-emerald-200"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-[#00A651] shrink-0 mt-0.5" />
            <span>{migrationNotice}</span>
          </div>
          <button
            type="button"
            onClick={clearMigrationNotice}
            aria-label="Dismiss migration notice"
            className="p-1 rounded-md hover:bg-emerald-100 dark:hover:bg-emerald-900/40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {pendingLocalMigration && (
        <div className="mb-4 p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
            <CloudUpload className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Local browser records found</p>
              <p className="text-amber-800 dark:text-amber-300 mt-0.5">
                Found {pendingLocalMigration.transactionsCount} transactions,{' '}
                {pendingLocalMigration.futureExpensesCount} future expenses, and{' '}
                {pendingLocalMigration.deliveriesCount} Shopee deliveries stored locally on this
                device. Merge them into your cloud account without overwriting existing cloud data?
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={migratingBusy}
              onClick={dismissLocalMigration}
              className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 text-xs font-medium text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/40"
            >
              Skip
            </button>
            <button
              type="button"
              disabled={migratingBusy}
              onClick={async () => {
                setMigratingBusy(true);
                try {
                  await confirmMergeLocalMigration();
                } finally {
                  setMigratingBusy(false);
                }
              }}
              className="px-3.5 py-1.5 rounded-lg bg-[#00A651] hover:bg-[#008f45] text-white text-xs font-semibold disabled:opacity-60"
            >
              {migratingBusy ? 'Merging...' : 'Merge into Cloud'}
            </button>
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="space-y-4 py-4" aria-busy="true" aria-label="Loading financial records">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
            {[1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className="h-28 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse"
              />
            ))}
          </div>
          <div className="h-64 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
        </div>
      ) : (
        <>
          {activeSection === 'dashboard' && (
            <DashboardView
              onNavigate={setActiveSection}
              onOpenQuickAdd={handleOpenQuickAdd}
              onEditFutureExpense={handleEditFutureExpense}
            />
          )}
          {activeSection === 'income' && (
            <IncomeView onEditTransaction={handleEditTransaction} />
          )}
          {activeSection === 'expenses' && (
            <ExpensesView onEditTransaction={handleEditTransaction} />
          )}
          {activeSection === 'future-expenses' && (
            <FutureExpensesView
              initialEditingId={editingFutureExpenseId}
              onClearInitialEditing={() => setEditingFutureExpenseId(null)}
            />
          )}
          {activeSection === 'transactions' && (
            <TransactionsView onEditTransaction={handleEditTransaction} />
          )}
          {activeSection === 'deliveries' && <DeliveryTrackerView />}
          {activeSection === 'reports' && <ReportsBudgetView />}
          {activeSection === 'settings' && <SettingsView />}
        </>
      )}

      <QuickAddModal
        isOpen={quickAddOpen}
        initialType={quickAddType}
        editingTransaction={editingTransaction}
        onClose={() => {
          setQuickAddOpen(false);
          setEditingTransaction(null);
        }}
      />

      <FloatingCalculator />

      <ConfirmModal
        isOpen={false}
        title=""
        message=""
        onClose={() => undefined}
        actions={[]}
      />
    </Layout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FinanceProvider>
        <AppShell />
      </FinanceProvider>
    </ErrorBoundary>
  );
}
