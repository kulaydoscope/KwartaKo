import React, { useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Calculator,
  CalendarClock,
  LayoutDashboard,
  ListOrdered,
  Menu,
  Moon,
  Package,
  Plus,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import type { NavSection } from '../types/finance';
import { formatDisplayDate } from '../utils/manilaDate';

interface LayoutProps {
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  onOpenQuickAdd: (defaultType?: 'expense' | 'income') => void;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'income', label: 'Income', icon: ArrowDownLeft },
  { id: 'expenses', label: 'Expenses', icon: ArrowUpRight },
  { id: 'future-expenses', label: 'Future Expenses', icon: CalendarClock },
  { id: 'transactions', label: 'Transactions', icon: ListOrdered },
  { id: 'deliveries', label: 'Delivery Tracker', icon: Package },
  { id: 'reports', label: 'Reports & Budget', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const SECTION_TITLES: Record<NavSection, string> = {
  dashboard: 'Dashboard',
  income: 'Income Tracker',
  expenses: 'Expense Tracker',
  'future-expenses': 'Future Expenses',
  transactions: 'Transaction History',
  deliveries: 'Delivery Tracker',
  reports: 'Reports & Budget',
  settings: 'Settings',
};

function KwartaKoLogo() {
  return (
    <div className="flex items-center gap-2.5">
      <svg
        width="34"
        height="34"
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0 shadow-xs"
      >
        <rect width="36" height="36" rx="8" fill="#00A651" />
        <path d="M10 8H13V16.5L19.5 8H23.5L16 17.5L24 28H20L13 18.5V28H10V8Z" fill="white" />
        <rect x="11.5" y="13" width="5.5" height="1.75" fill="#00A651" rx="0.5" />
        <rect x="11.5" y="16.5" width="5.5" height="1.75" fill="#00A651" rx="0.5" />
      </svg>
      <span className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
        Kwarta<span className="text-[#00A651]">Ko</span>
      </span>
    </div>
  );
}

export function Layout({
  activeSection,
  onNavigate,
  onOpenQuickAdd,
  children,
}: LayoutProps) {
  const {
    preferences,
    toggleTheme,
    setTheme,
    todayIso,
    deliveries,
    futureExpenses,
    calcMode,
    setCalcMode,
  } = useFinance();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeDeliveriesCount = deliveries.filter(
    (d) => d.status !== 'Delivered' && d.status !== 'Cancelled'
  ).length;

  const pendingFutureCount = futureExpenses.filter((f) => f.status === 'Pending').length;

  const handleToggleCalculator = () => {
    setCalcMode(calcMode === 'expanded' ? 'minimized' : 'expanded');
  };

  const handleSelectNav = (id: NavSection) => {
    onNavigate(id);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="h-16 px-6 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
          <a
            href="#dashboard"
            onClick={(e) => {
              e.preventDefault();
              handleSelectNav('dashboard');
            }}
            className="focus:outline-hidden rounded-lg"
          >
            <KwartaKoLogo />
          </a>
        </div>

        <nav aria-label="Primary Navigation" className="flex-1 px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            const badgeCount =
              item.id === 'deliveries'
                ? activeDeliveriesCount
                : item.id === 'future-expenses'
                ? pendingFutureCount
                : 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNav(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap ${
                  isActive
                    ? 'bg-[#00A651] text-white dark:bg-[#00A651] dark:text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {badgeCount > 0 && (
                  <span
                    className={`font-mono-num text-xs ${
                      isActive ? 'text-teal-100' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 space-y-1">
          <div className="flex items-center justify-between">
            <span>Today (Manila)</span>
            <span className="font-mono-num text-slate-700 dark:text-slate-300">
              {formatDisplayDate(todayIso)}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>Currency</span>
            <span className="font-mono-num text-slate-700 dark:text-slate-300">PHP (₱)</span>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col h-full">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <a
                href="#dashboard"
                onClick={(e) => {
                  e.preventDefault();
                  handleSelectNav('dashboard');
                }}
                className="focus:outline-hidden rounded-lg"
              >
                <KwartaKoLogo />
              </a>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav aria-label="Mobile Navigation" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                const badgeCount =
                  item.id === 'deliveries'
                    ? activeDeliveriesCount
                    : item.id === 'future-expenses'
                    ? pendingFutureCount
                    : 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectNav(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`w-full flex items-center justify-between px-3 py-3 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-[#00A651] text-white dark:bg-[#00A651] shadow-xs'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {badgeCount > 0 && (
                      <span className="font-mono-num text-xs opacity-80">{badgeCount}</span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              Manila Date: <span className="font-mono-num">{formatDisplayDate(todayIso)}</span>
            </div>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 lg:px-8 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-display text-base sm:text-lg font-semibold text-slate-900 dark:text-white truncate">
              {SECTION_TITLES[activeSection]}
            </h1>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={handleToggleCalculator}
              aria-label={
                calcMode === 'expanded'
                  ? 'Minimize calculator'
                  : calcMode === 'hidden'
                  ? 'Show calculator'
                  : 'Open calculator'
              }
              title="Toggle floating calculator"
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                calcMode === 'expanded'
                  ? 'border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:border-teal-500 dark:text-teal-300'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
            >
              <Calculator className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Calculator</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (preferences.theme === 'light') setTheme('dark');
                else if (preferences.theme === 'dark') setTheme('black');
                else setTheme('light');
              }}
              aria-label={
                preferences.theme === 'light'
                  ? 'Switch to dark mode'
                  : preferences.theme === 'dark'
                  ? 'Switch to black mode'
                  : 'Switch to light mode'
              }
              title={
                preferences.theme === 'light'
                  ? 'Switch to dark mode'
                  : preferences.theme === 'dark'
                  ? 'Switch to black mode'
                  : 'Switch to light mode'
              }
              className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              {preferences.theme === 'light' ? (
                <>
                  <Sun className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="hidden sm:inline">Light Mode</span>
                </>
              ) : preferences.theme === 'dark' ? (
                <>
                  <Moon className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
                  <span className="hidden sm:inline">Dark Mode</span>
                </>
              ) : (
                <>
                  <Moon className="w-4 h-4 text-slate-400 shrink-0" />
                  <span className="hidden sm:inline">Black Mode</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => onOpenQuickAdd(activeSection === 'income' ? 'income' : 'expense')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Quick Add</span>
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
