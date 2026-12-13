import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Link2,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import type {
  DeliveryExpenseLinkMode,
  DeliveryRecord,
  DeliveryStatus,
} from '../types/finance';
import { DELIVERY_STATUSES } from '../types/finance';
import {
  calculateTotalShopeeSpend,
  filterAndSortDeliveries,
  getDeliveryArrivalIndicator,
  isDeliveryActive,
  isDeliveryOverdue,
} from '../utils/deliveryLogic';
import {
  centavosToInputString,
  formatCentavos,
  parsePesoToCentavos,
} from '../utils/financeMath';
import { addDaysISO, formatDisplayDate, isValidISODate } from '../utils/manilaDate';
import { ConfirmModal } from './ConfirmModal';

export function DeliveryTrackerView() {
  const {
    deliveries,
    futureExpenses,
    todayIso,
    addDelivery,
    updateDelivery,
    updateDeliveryStatus,
    deleteDelivery,
    markFutureExpenseAsPaid,
    registerAmountTarget,
    unregisterAmountTarget,
    focusAmountTarget,
  } = useFinance();

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingDelivery, setEditingDelivery] = useState<DeliveryRecord | null>(null);

  // Form fields
  const [itemName, setItemName] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [orderDate, setOrderDate] = useState(todayIso);
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState(() =>
    addDaysISO(todayIso, 3)
  );
  const [actualDeliveryDate, setActualDeliveryDate] = useState('');
  const [status, setStatus] = useState<DeliveryStatus>('Ordered');
  const [trackingNumber, setTrackingNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [expenseLinkMode, setExpenseLinkMode] = useState<DeliveryExpenseLinkMode>('actual');
  const [formError, setFormError] = useState('');

  // Filters & sorting
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    DeliveryStatus | 'ALL' | 'ACTIVE' | 'DELAYED'
  >('ALL');
  const [sortOrder, setSortOrder] = useState<
    'expected_asc' | 'expected_desc' | 'order_desc' | 'amount_desc'
  >('expected_asc');

  // Delete confirmation
  const [deletingDelivery, setDeletingDelivery] = useState<DeliveryRecord | null>(null);

  useEffect(() => {
    if (!isFormOpen) return;
    registerAmountTarget({
      id: 'delivery-form-modal',
      label: 'Shopee Order Amount',
      priority: 2,
      setAmount: (val) => setAmountStr(val),
    });
    return () => unregisterAmountTarget('delivery-form-modal');
  }, [isFormOpen, registerAmountTarget, unregisterAmountTarget]);

  const openNewForm = () => {
    setEditingDelivery(null);
    setItemName('');
    setAmountStr('');
    setOrderDate(todayIso);
    setExpectedDeliveryDate(addDaysISO(todayIso, 3));
    setActualDeliveryDate('');
    setStatus('Ordered');
    setTrackingNumber('');
    setNotes('');
    setExpenseLinkMode('actual');
    setFormError('');
    setIsFormOpen(true);
  };

  const openEditForm = (del: DeliveryRecord) => {
    setEditingDelivery(del);
    setItemName(del.itemName);
    setAmountStr(centavosToInputString(del.amountCentavos));
    setOrderDate(del.orderDate);
    setExpectedDeliveryDate(del.expectedDeliveryDate);
    setActualDeliveryDate(del.actualDeliveryDate ?? '');
    setStatus(del.status);
    setTrackingNumber(del.trackingNumber ?? '');
    setNotes(del.notes);
    setExpenseLinkMode(del.expenseLinkMode ?? (del.linkToExpense ? 'actual' : 'none'));
    setFormError('');
    setIsFormOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const trimmedName = itemName.trim();
    if (!trimmedName) {
      setFormError('Please enter the item name or delivery label.');
      return;
    }

    const centavos = parsePesoToCentavos(amountStr);
    if (centavos === null) {
      setFormError('Please enter a valid positive order amount in ₱.');
      return;
    }

    if (!isValidISODate(orderDate) || !isValidISODate(expectedDeliveryDate)) {
      setFormError('Please select valid order and expected delivery dates.');
      return;
    }

    if (actualDeliveryDate && !isValidISODate(actualDeliveryDate)) {
      setFormError('Actual delivery date is invalid.');
      return;
    }

    const payload = {
      itemName: trimmedName,
      amountCentavos: centavos,
      orderDate,
      expectedDeliveryDate,
      actualDeliveryDate: actualDeliveryDate || undefined,
      status,
      trackingNumber: trackingNumber.trim() || undefined,
      notes,
      linkToExpense: expenseLinkMode === 'actual',
      expenseLinkMode,
    };

    if (editingDelivery) {
      updateDelivery(editingDelivery.id, payload);
    } else {
      addDelivery(payload);
    }

    setIsFormOpen(false);
    setEditingDelivery(null);
  };

  const filteredDeliveries = useMemo(
    () =>
      filterAndSortDeliveries(deliveries, {
        search,
        statusFilter,
        todayIso,
        sortOrder,
      }),
    [deliveries, search, statusFilter, todayIso, sortOrder]
  );

  const stats = useMemo(() => {
    const active = deliveries.filter((d) => isDeliveryActive(d.status));
    const delayed = deliveries.filter((d) => isDeliveryOverdue(d, todayIso));
    const arrivingSoon = active.filter((d) => {
      const ind = getDeliveryArrivalIndicator(d, todayIso);
      return ind === 'Arriving Today' || ind === 'Arriving Tomorrow';
    });
    const totalSpend = calculateTotalShopeeSpend(deliveries);
    return {
      activeCount: active.length,
      delayedCount: delayed.length,
      arrivingSoonCount: arrivingSoon.length,
      totalSpendCentavos: totalSpend,
    };
  }, [deliveries, todayIso]);

  return (
    <div className="space-y-6">
      {/* Header Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Waiting for Delivery
          </p>
          <p
            data-testid="del-active-count"
            className="mt-2 font-mono-num text-2xl font-bold text-slate-900 dark:text-white"
          >
            {stats.activeCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Active Shopee orders</p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Arriving Today / Tomorrow
          </p>
          <p className="mt-2 font-mono-num text-2xl font-bold text-teal-700 dark:text-teal-400">
            {stats.arrivingSoonCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Expected within 24h</p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Delayed / Overdue
          </p>
          <p
            className={`mt-2 font-mono-num text-2xl font-bold ${
              stats.delayedCount > 0
                ? 'text-red-600 dark:text-red-400'
                : 'text-slate-900 dark:text-white'
            }`}
          >
            {stats.delayedCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Past expected date</p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Shopee Spend
          </p>
          <p
            data-testid="del-total-spend"
            className="mt-2 font-mono-num text-2xl font-bold text-orange-600 dark:text-orange-400"
          >
            {formatCentavos(stats.totalSpendCentavos)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Excluding cancelled orders
          </p>
        </div>
      </div>

      {/* Action & Filter Bar */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Shopee Orders
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Manual delivery tracker — update parcel status as orders move in your Shopee app.
            </p>
          </div>
          <button
            type="button"
            onClick={openNewForm}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Add Shopee Delivery</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search item or tracking #..."
              aria-label="Search deliveries"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(
                e.target.value as DeliveryStatus | 'ALL' | 'ACTIVE' | 'DELAYED'
              )
            }
            aria-label="Filter deliveries by status"
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Waiting / In Progress</option>
            <option value="DELAYED">Delayed / Overdue</option>
            {DELIVERY_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={sortOrder}
            onChange={(e) =>
              setSortOrder(
                e.target.value as
                  | 'expected_asc'
                  | 'expected_desc'
                  | 'order_desc'
                  | 'amount_desc'
              )
            }
            aria-label="Sort deliveries"
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
          >
            <option value="expected_asc">Sort: Expected Delivery (Earliest)</option>
            <option value="expected_desc">Sort: Expected Delivery (Latest)</option>
            <option value="order_desc">Sort: Order Date (Newest)</option>
            <option value="amount_desc">Sort: Highest Amount</option>
          </select>
        </div>
      </section>

      {/* Delivery Cards Grid */}
      {filteredDeliveries.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center">
          <Package className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            {deliveries.length === 0
              ? 'No Shopee deliveries tracked yet'
              : 'No deliveries match your filters'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
            Add your Shopee orders to keep track of expected arrival dates, tracking numbers, and
            linked shopping expenses.
          </p>
          {deliveries.length === 0 && (
            <button
              type="button"
              onClick={openNewForm}
              className="mt-5 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 text-white text-sm font-medium"
            >
              <Plus className="w-4 h-4" />
              <span>Track First Shopee Order</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredDeliveries.map((del) => {
            const indicator = getDeliveryArrivalIndicator(del, todayIso);
            const isDelayed = indicator === 'Delayed';
            const isToday = indicator === 'Arriving Today';
            const isTomorrowOrSoon =
              indicator === 'Arriving Tomorrow' || indicator === 'Arriving Soon';

            const IndicatorIcon = isDelayed
              ? AlertCircle
              : indicator === 'Delivered'
              ? CheckCircle2
              : isToday || isTomorrowOrSoon
              ? Truck
              : Clock;

            const indicatorTextClass = isDelayed
              ? 'text-red-600 dark:text-red-400'
              : isToday
              ? 'text-teal-700 dark:text-teal-400'
              : isTomorrowOrSoon
              ? 'text-amber-600 dark:text-amber-400'
              : indicator === 'Delivered'
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-slate-500 dark:text-slate-400';

            return (
              <article
                key={del.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white truncate">
                        {del.itemName}
                      </h3>
                      <div className={`mt-1 inline-flex items-center gap-1.5 text-xs font-medium ${indicatorTextClass}`}>
                        <IndicatorIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>{indicator}</span>
                      </div>
                    </div>
                    <span className="font-mono-num text-base font-bold text-slate-900 dark:text-white shrink-0">
                      {formatCentavos(del.amountCentavos)}
                    </span>
                  </div>

                  <dl className="grid grid-cols-2 gap-y-2 gap-x-4 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">Order Date</dt>
                      <dd className="font-mono-num font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                        {formatDisplayDate(del.orderDate)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">Expected Arrival</dt>
                      <dd
                        className={`font-mono-num font-medium mt-0.5 ${
                          isDelayed
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {formatDisplayDate(del.expectedDeliveryDate)}
                      </dd>
                    </div>
                    {del.actualDeliveryDate && (
                      <div>
                        <dt className="text-slate-500 dark:text-slate-400">Actual Delivery</dt>
                        <dd className="font-mono-num font-medium text-emerald-700 dark:text-emerald-400 mt-0.5">
                          {formatDisplayDate(del.actualDeliveryDate)}
                        </dd>
                      </div>
                    )}
                    {del.trackingNumber && (
                      <div className="col-span-2">
                        <dt className="text-slate-500 dark:text-slate-400">Tracking Number</dt>
                        <dd className="font-mono-num text-slate-800 dark:text-slate-200 mt-0.5 break-all">
                          {del.trackingNumber}
                        </dd>
                      </div>
                    )}
                  </dl>

                  {del.notes && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      {del.notes}
                    </p>
                  )}

                  {(() => {
                    const linkedFe = del.linkedFutureExpenseId
                      ? futureExpenses.find((f) => f.id === del.linkedFutureExpenseId)
                      : undefined;

                    if (linkedFe) {
                      return (
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span
                            className={`inline-flex items-center gap-1.5 ${
                              linkedFe.status === 'Paid'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : linkedFe.status === 'Cancelled'
                                ? 'text-slate-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {linkedFe.status === 'Paid'
                                ? 'Future Expense · Paid'
                                : linkedFe.status === 'Cancelled'
                                ? 'Future Expense · Cancelled'
                                : 'Future Expense · Unpaid COD / Later'}
                            </span>
                          </span>
                          {linkedFe.status === 'Pending' && (
                            <button
                              type="button"
                              onClick={() =>
                                markFutureExpenseAsPaid(linkedFe.id, {
                                  actualAmountCentavos: linkedFe.expectedAmountCentavos,
                                  actualPaymentDate: todayIso,
                                })
                              }
                              className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-medium whitespace-nowrap"
                            >
                              Mark Paid
                            </button>
                          )}
                        </div>
                      );
                    }

                    if (del.linkToExpense && del.linkedExpenseId) {
                      return (
                        <p className="inline-flex items-center gap-1.5 text-xs text-teal-700 dark:text-teal-400">
                          <Link2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Synced with Actual Expenses</span>
                        </p>
                      );
                    }

                    return null;
                  })()}
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <select
                    value={del.status}
                    onChange={(e) =>
                      updateDeliveryStatus(del.id, e.target.value as DeliveryStatus)
                    }
                    aria-label={`Status for '${del.itemName}'`}
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-800 dark:text-slate-200"
                  >
                    {DELIVERY_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditForm(del)}
                      aria-label={`Edit '${del.itemName}'`}
                      className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingDelivery(del)}
                      aria-label={`Delete '${del.itemName}'`}
                      className="p-1.5 rounded-md text-slate-500 hover:text-red-600 hover:bg-red-50 dark:text-slate-400 dark:hover:text-red-400 dark:hover:bg-red-950/50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Add / Edit Shopee Delivery Modal */}
      {isFormOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delivery-modal-title"
        >
          <div className="w-full max-w-lg rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
              <h2
                id="delivery-modal-title"
                className="font-display text-lg font-semibold text-slate-900 dark:text-white"
              >
                {editingDelivery ? 'Edit Shopee Delivery' : 'Add Shopee Delivery'}
              </h2>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                aria-label="Close delivery form"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              {formError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300"
                >
                  {formError}
                </div>
              )}

              <div>
                <label
                  htmlFor="del-name"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Item Name / Delivery Label *
                </label>
                <input
                  id="del-name"
                  type="text"
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder="e.g. Phone Case, Gym Equipment, Perfume"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  autoFocus
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="del-amount"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Order Amount (₱) *
                  </label>
                  <input
                    id="del-amount"
                    type="text"
                    inputMode="decimal"
                    value={amountStr}
                    onFocus={() => focusAmountTarget('delivery-form-modal')}
                    onChange={(e) => setAmountStr(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label
                    htmlFor="del-status"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Order Status *
                  </label>
                  <select
                    id="del-status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as DeliveryStatus)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  >
                    {DELIVERY_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label
                    htmlFor="del-order-date"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Order Date *
                  </label>
                  <input
                    id="del-order-date"
                    type="date"
                    value={orderDate}
                    onChange={(e) => setOrderDate(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono-num text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label
                    htmlFor="del-expected-date"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Expected Delivery *
                  </label>
                  <input
                    id="del-expected-date"
                    type="date"
                    value={expectedDeliveryDate}
                    onChange={(e) => setExpectedDeliveryDate(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono-num text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label
                    htmlFor="del-actual-date"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Actual Delivery
                  </label>
                  <input
                    id="del-actual-date"
                    type="date"
                    value={actualDeliveryDate}
                    onChange={(e) => setActualDeliveryDate(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono-num text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="del-tracking"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Shopee Tracking Number (Optional)
                </label>
                <input
                  id="del-tracking"
                  type="text"
                  value={trackingNumber}
                  onChange={(e) => setTrackingNumber(e.target.value)}
                  placeholder="e.g. SPXPH0123456789"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label
                  htmlFor="del-notes"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Notes (Optional)
                </label>
                <textarea
                  id="del-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Shop name, courier, COD or ShopeePay details"
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <fieldset className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
                <legend className="text-xs font-semibold text-slate-700 dark:text-slate-300 px-1">
                  Expense Tracking Mode
                </legend>
                <label className="flex items-start gap-2.5 cursor-pointer text-xs">
                  <input
                    type="radio"
                    name="del-expense-mode"
                    value="actual"
                    checked={expenseLinkMode === 'actual'}
                    onChange={() => setExpenseLinkMode('actual')}
                    className="mt-0.5 text-teal-700 focus:ring-teal-600"
                  />
                  <span>
                    <span className="font-medium text-slate-800 dark:text-slate-200 block">
                      Add as Actual Expense (Already Paid)
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      Deducted immediately from actual balance (ShopeePay / GCash / Card).
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 cursor-pointer text-xs">
                  <input
                    type="radio"
                    name="del-expense-mode"
                    value="future"
                    checked={expenseLinkMode === 'future'}
                    onChange={() => setExpenseLinkMode('future')}
                    className="mt-0.5 text-teal-700 focus:ring-teal-600"
                  />
                  <span>
                    <span className="font-medium text-slate-800 dark:text-slate-200 block">
                      Add as Future Expense (Pay Later / COD)
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      Tracked as an unpaid commitment until you mark it Paid.
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 cursor-pointer text-xs">
                  <input
                    type="radio"
                    name="del-expense-mode"
                    value="none"
                    checked={expenseLinkMode === 'none'}
                    onChange={() => setExpenseLinkMode('none')}
                    className="mt-0.5 text-teal-700 focus:ring-teal-600"
                  />
                  <span>
                    <span className="font-medium text-slate-800 dark:text-slate-200 block">
                      Do not link to expenses
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      Track parcel arrival dates only.
                    </span>
                  </span>
                </label>
              </fieldset>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-medium transition-colors"
                >
                  {editingDelivery ? 'Save Changes' : 'Save Delivery'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Delivery Confirmation (handles linked expense or future expense prompt) */}
      <ConfirmModal
        isOpen={deletingDelivery !== null}
        title="Delete Shopee Delivery"
        message={
          deletingDelivery?.linkedFutureExpenseId
            ? `"${deletingDelivery.itemName}" (${formatCentavos(
                deletingDelivery.amountCentavos
              )}) is linked to a Future Expense record. Would you like to delete the linked future expense as well?`
            : deletingDelivery?.linkedExpenseId
            ? `"${deletingDelivery.itemName}" (${formatCentavos(
                deletingDelivery.amountCentavos
              )}) is linked to an actual expense record. Would you like to delete the linked expense as well?`
            : deletingDelivery
            ? `Remove "${deletingDelivery.itemName}" from your delivery tracker?`
            : ''
        }
        onClose={() => setDeletingDelivery(null)}
        actions={
          deletingDelivery?.linkedExpenseId || deletingDelivery?.linkedFutureExpenseId
            ? [
                {
                  label: 'Cancel',
                  variant: 'secondary',
                  onClick: () => setDeletingDelivery(null),
                },
                {
                  label: 'Delete Delivery Only',
                  variant: 'secondary',
                  onClick: () => {
                    deleteDelivery(deletingDelivery.id, false);
                    setDeletingDelivery(null);
                  },
                },
                {
                  label: 'Delete Both',
                  variant: 'danger',
                  onClick: () => {
                    deleteDelivery(deletingDelivery.id, true);
                    setDeletingDelivery(null);
                  },
                },
              ]
            : [
                {
                  label: 'Cancel',
                  variant: 'secondary',
                  onClick: () => setDeletingDelivery(null),
                },
                {
                  label: 'Delete Delivery',
                  variant: 'danger',
                  onClick: () => {
                    if (deletingDelivery) deleteDelivery(deletingDelivery.id, false);
                    setDeletingDelivery(null);
                  },
                },
              ]
        }
      />
    </div>
  );
}
