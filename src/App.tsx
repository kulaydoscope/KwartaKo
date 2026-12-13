import React, { useState } from 'react';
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

function AppShell() {
  const { isLoading } = useFinance();
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddType, setQuickAddType] = useState<TransactionType>('expense');
  const [editingTransaction, setEditingTransaction] = useState<TransactionRecord | null>(null);
  const [editingFutureExpenseId, setEditingFutureExpenseId] = useState<string | null>(null);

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

  return (
    <Layout
      activeSection={activeSection}
      onNavigate={setActiveSection}
      onOpenQuickAdd={handleOpenQuickAdd}
    >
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
    </Layout>
  );
}

export default function App() {
  return (
    <FinanceProvider>
      <AppShell />
    </FinanceProvider>
  );
}
