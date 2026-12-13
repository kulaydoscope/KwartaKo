import React, { useRef, useState } from 'react';
import { Cloud, CloudOff, Download, LogOut, Moon, Plus, Sun, Trash2, Upload } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import type { AppBackupPayload, TransactionType } from '../types/finance';
import {
  createBackupPayload,
  exportDeliveriesToCsv,
  exportFutureExpensesToCsv,
  exportTransactionsToCsv,
  parseAndValidateBackupJson,
} from '../utils/exportImport';
import { ConfirmModal } from './ConfirmModal';

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function SettingsView() {
  const {
    user,
    isOnline,
    isSyncing,
    signOutAccount,
    transactions,
    deliveries,
    futureExpenses,
    categories,
    preferences,
    todayIso,
    setTheme,
    addCustomCategory,
    deleteCustomCategory,
    importBackup,
    clearAllData,
  } = useFinance();

  const [newCatName, setNewCatName] = useState('');
  const [newCatType, setNewCatType] = useState<TransactionType>('expense');
  const [catFeedback, setCatFeedback] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingBackup, setPendingBackup] = useState<AppBackupPayload | null>(null);
  const [importFeedback, setImportFeedback] = useState('');
  const [importError, setImportError] = useState('');
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    setCatFeedback('');
    const res = addCustomCategory(newCatName, newCatType);
    if (!res.ok) {
      setCatFeedback(res.error ?? 'Failed to add category.');
      return;
    }
    setNewCatName('');
    setCatFeedback('Custom category added.');
  };

  const handleExportTransactionsCsv = () => {
    const csv = exportTransactionsToCsv(transactions);
    triggerDownload(`pesoledger-transactions-${todayIso}.csv`, csv, 'text/csv;charset=utf-8;');
  };

  const handleExportDeliveriesCsv = () => {
    const csv = exportDeliveriesToCsv(deliveries);
    triggerDownload(`pesoledger-deliveries-${todayIso}.csv`, csv, 'text/csv;charset=utf-8;');
  };

  const handleExportFutureExpensesCsv = () => {
    const csv = exportFutureExpensesToCsv(futureExpenses);
    triggerDownload(`pesoledger-future-expenses-${todayIso}.csv`, csv, 'text/csv;charset=utf-8;');
  };

  const handleExportJsonBackup = () => {
    const payload = createBackupPayload({
      transactions,
      deliveries,
      futureExpenses,
      categories,
      preferences,
    });
    triggerDownload(
      `pesoledger-backup-${todayIso}.json`,
      JSON.stringify(payload, null, 2),
      'application/json'
    );
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportFeedback('');
    setImportError('');
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = parseAndValidateBackupJson(text);
      setPendingBackup(parsed);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to parse backup JSON.');
    } finally {
      e.target.value = '';
    }
  };

  const customCategories = categories.filter((c) => !c.isDefault);

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Account & Cloud Sync */}
      {user && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Account &amp; Cloud Sync
              </h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-emerald-50 dark:bg-emerald-950/50 text-[#00A651]">
                {!isOnline ? (
                  <>
                    <CloudOff className="w-3.5 h-3.5 text-amber-500" />
                    <span className="text-amber-600 dark:text-amber-400">Offline cache active</span>
                  </>
                ) : isSyncing ? (
                  <span>Syncing changes...</span>
                ) : (
                  <>
                    <Cloud className="w-3.5 h-3.5" />
                    <span>Real-time sync active</span>
                  </>
                )}
              </span>
            </div>
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              {user.displayName || 'KwartaKo User'}
              {user.email ? ` · ${user.email}` : ''}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Your financial records are securely tied to your account and synchronized across any device you sign in to.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void signOutAccount()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </section>
      )}

      {/* Theme Preferences */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
          Appearance
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Your theme preference is saved automatically to your cloud account and browser.
        </p>

        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => setTheme('light')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border text-sm font-medium transition-colors ${
              preferences.theme === 'light'
                ? 'border-teal-700 bg-teal-50 text-teal-900 dark:bg-teal-950/50 dark:text-teal-200'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Sun className="w-4 h-4" />
            <span>Light Mode</span>
          </button>

          <button
            type="button"
            onClick={() => setTheme('dark')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border text-sm font-medium transition-colors ${
              preferences.theme === 'dark'
                ? 'border-teal-500 bg-teal-950/60 text-teal-200'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Moon className="w-4 h-4" />
            <span>Dark Mode</span>
          </button>

          <button
            type="button"
            onClick={() => setTheme('black')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border text-sm font-medium transition-colors ${
              preferences.theme === 'black'
                ? 'border-teal-500 bg-teal-950/60 text-teal-200'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Moon className="w-4 h-4 text-slate-400" />
            <span>Grey / Black Mode</span>
          </button>
        </div>
      </section>

      {/* Custom Categories */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Custom Categories
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Create additional income or expense categories tailored to your spending habits.
          </p>
        </div>

        <form onSubmit={handleAddCategory} className="flex flex-col sm:flex-row gap-3">
          <select
            value={newCatType}
            onChange={(e) => setNewCatType(e.target.value as TransactionType)}
            aria-label="Category type"
            className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
          >
            <option value="expense">Expense Category</option>
            <option value="income">Income Category</option>
          </select>
          <input
            type="text"
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            placeholder="e.g. Pets, Gifts, Side Hustle"
            aria-label="Custom category name"
            className="flex-1 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 text-white text-sm font-medium whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Category</span>
          </button>
        </form>

        {catFeedback && (
          <p className="text-xs text-slate-600 dark:text-slate-300">{catFeedback}</p>
        )}

        {customCategories.length > 0 && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            {customCategories.map((cat) => (
              <div
                key={cat.id}
                className="py-2.5 flex items-center justify-between text-sm"
              >
                <div>
                  <span className="font-medium text-slate-900 dark:text-white">
                    {cat.name}
                  </span>
                  <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">
                    · {cat.type === 'income' ? 'Income' : 'Expense'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => deleteCustomCategory(cat.id)}
                  aria-label={`Delete category '${cat.name}'`}
                  className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:text-red-400 dark:hover:bg-red-950/50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* CSV Export & JSON Backup */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Export &amp; Data Backup
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Download spreadsheets in CSV format or save a full JSON backup to restore anytime.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={handleExportTransactionsCsv}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="w-4 h-4" />
            <span>Export Transactions CSV</span>
          </button>

          <button
            type="button"
            onClick={handleExportFutureExpensesCsv}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="w-4 h-4" />
            <span>Export Future Expenses CSV</span>
          </button>

          <button
            type="button"
            onClick={handleExportDeliveriesCsv}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="w-4 h-4" />
            <span>Export Deliveries CSV</span>
          </button>
        </div>

        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExportJsonBackup}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600 text-white text-sm font-medium"
          >
            <Download className="w-4 h-4" />
            <span>Download Full JSON Backup</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleFileChange}
            className="hidden"
            aria-label="Import JSON backup file"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Upload className="w-4 h-4" />
            <span>Restore JSON Backup</span>
          </button>
        </div>

        {importError && (
          <p role="alert" className="text-xs text-red-600 dark:text-red-400">
            {importError}
          </p>
        )}
        {importFeedback && (
          <p role="status" className="text-xs text-emerald-700 dark:text-emerald-400">
            {importFeedback}
          </p>
        )}
      </section>

      {/* Danger Zone: Clear Data */}
      <section className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/60 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-semibold text-red-700 dark:text-red-400">
            Reset Account Data
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Permanently erase all transactions, future expenses, deliveries, custom categories, and budgets from your cloud account.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setConfirmClearOpen(true)}
          className="px-4 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-medium whitespace-nowrap shrink-0"
        >
          Clear All Data
        </button>
      </section>

      <ConfirmModal
        isOpen={pendingBackup !== null}
        title="Restore JSON Backup"
        message={
          pendingBackup
            ? `Found ${pendingBackup.transactions.length} transactions, ${
                pendingBackup.futureExpenses?.length ?? 0
              } future expenses, and ${pendingBackup.deliveries.length} Shopee deliveries in backup. Would you like to merge without duplicates or replace your current data?`
            : ''
        }
        onClose={() => setPendingBackup(null)}
        actions={
          pendingBackup
            ? [
                {
                  label: 'Cancel',
                  variant: 'secondary',
                  onClick: () => setPendingBackup(null),
                },
                {
                  label: 'Merge (No Duplicates)',
                  variant: 'primary',
                  onClick: () => {
                    const res = importBackup(pendingBackup, 'merge');
                    setImportFeedback(
                      `Merged backup: added ${res.addedTransactions} transactions, ${res.addedFutureExpenses} future expenses, and ${res.addedDeliveries} deliveries.`
                    );
                    setPendingBackup(null);
                  },
                },
                {
                  label: 'Replace All',
                  variant: 'danger',
                  onClick: () => {
                    const res = importBackup(pendingBackup, 'replace');
                    setImportFeedback(
                      `Restored ${res.addedTransactions} transactions, ${res.addedFutureExpenses} future expenses, and ${res.addedDeliveries} deliveries.`
                    );
                    setPendingBackup(null);
                  },
                },
              ]
            : []
        }
      />

      <ConfirmModal
        isOpen={confirmClearOpen}
        title="Clear All Cloud Account Data"
        message="This will permanently delete all recorded income, expenses, future expenses, Shopee deliveries, and custom categories from your synced cloud account. Export a JSON backup first if you want to keep a copy."
        onClose={() => setConfirmClearOpen(false)}
        actions={[
          {
            label: 'Cancel',
            variant: 'secondary',
            onClick: () => setConfirmClearOpen(false),
          },
          {
            label: 'Erase Everything',
            variant: 'danger',
            onClick: () => {
              clearAllData();
              setConfirmClearOpen(false);
              setImportFeedback('All synced account records have been cleared.');
            },
          },
        ]}
      />
    </div>
  );
}
