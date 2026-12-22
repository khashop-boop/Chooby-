import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Receipt, Search, Trash2 } from 'lucide-react';
import type { BrandedDocument } from '../components/DocumentModal';
import { Modal } from '../components/Modal';
import { computeCustomerAnalytics, formatDateDisplay, formatMoney } from '../lib/finance';
import {
  createWalletTransaction,
  deleteWalletTransaction,
} from '../lib/firestoreService';
import { formatAmountInput, parseAmountInput, todayISO } from '../lib/validation';
import { Folder } from 'lucide-react';
import { getCustomerFolderKey, UNCATEGORIZED_FOLDER_ID } from '../lib/finance';
import {
  PAYMENT_METHODS,
  WalletTransactionType,
  type BusinessSettings,
  type Category,
  type Customer,
  type Order,
  type WalletTransaction,
} from '../types/models';

interface WalletsPageProps {
  ownerId: string;
  actorEmail: string;
  settings: BusinessSettings;
  categories: Category[];
  customers: Customer[];
  transactions: WalletTransaction[];
  orders: Order[];
  preselectedCustomerId?: string | null;
  autoOpenModal?: boolean;
  onModalConsumed?: () => void;
  onOpenDocument: (doc: BrandedDocument) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function WalletsPage({
  ownerId,
  actorEmail,
  settings,
  categories,
  customers,
  transactions,
  orders,
  preselectedCustomerId,
  autoOpenModal,
  onModalConsumed,
  onOpenDocument,
  onNotify,
}: WalletsPageProps) {
  const sym = settings.currencySymbol;
  const [search, setSearch] = useState('');
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | WalletTransactionType>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<WalletTransaction | null>(null);

  const [customerId, setCustomerId] = useState('');
  const [type, setType] = useState<WalletTransactionType>(WalletTransactionType.DEPOSIT);
  const [amount, setAmount] = useState('');
  const [adjustmentDirection, setAdjustmentDirection] = useState<'credit' | 'debit'>('credit');
  const [paymentMethod, setPaymentMethod] = useState(PAYMENT_METHODS[0]);
  const [reference, setReference] = useState('');
  const [date, setDate] = useState(todayISO());
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (autoOpenModal) {
      setCustomerId(preselectedCustomerId || customers[0]?.id || '');
      setType(WalletTransactionType.DEPOSIT);
      setAmount('');
      setAdjustmentDirection('credit');
      setPaymentMethod(PAYMENT_METHODS[0]);
      setReference('');
      setDate(todayISO());
      setNotes('');
      setError(null);
      setModalOpen(true);
      onModalConsumed?.();
    }
  }, [autoOpenModal, preselectedCustomerId, customers, onModalConsumed]);

  const analyticsByCustomer = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeCustomerAnalytics>>();
    for (const c of customers) {
      map.set(c.id, computeCustomerAnalytics(c, transactions, orders));
    }
    return map;
  }, [customers, transactions, orders]);

  const validCategoryIds = useMemo(() => new Set(categories.map((c) => c.id)), [categories]);
  const categoryById = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );
  const customerById = useMemo(
    () => new Map(customers.map((c) => [c.id, c])),
    [customers]
  );

  const scopedCustomers = useMemo(() => {
    if (folderFilter === 'all') return customers;
    return customers.filter((c) => getCustomerFolderKey(c, validCategoryIds) === folderFilter);
  }, [customers, folderFilter, validCategoryIds]);

  const scopedCustomerIds = useMemo(
    () => new Set(scopedCustomers.map((c) => c.id)),
    [scopedCustomers]
  );

  const totals = useMemo(() => {
    let totalReceived = 0;
    let totalAvailable = 0;
    let totalDebt = 0;
    for (const tx of transactions) {
      if (folderFilter !== 'all' && !scopedCustomerIds.has(tx.customerId)) continue;
      if (tx.type === WalletTransactionType.DEPOSIT) totalReceived += tx.amount;
    }
    for (const c of scopedCustomers) {
      const a = analyticsByCustomer.get(c.id);
      if (!a) continue;
      if (a.walletBalance > 0) totalAvailable += a.walletBalance;
      if (a.walletBalance < 0) totalDebt += Math.abs(a.walletBalance);
    }
    return { totalReceived, totalAvailable, totalDebt };
  }, [transactions, analyticsByCustomer, folderFilter, scopedCustomerIds, scopedCustomers]);

  const filteredTx = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((t) => {
      if (folderFilter !== 'all' && !scopedCustomerIds.has(t.customerId)) return false;
      if (typeFilter !== 'all' && t.type !== typeFilter) return false;
      if (!q) return true;
      return (
        t.customerName.toLowerCase().includes(q) ||
        (t.reference || '').toLowerCase().includes(q) ||
        t.paymentMethod.toLowerCase().includes(q)
      );
    });
  }, [transactions, folderFilter, scopedCustomerIds, search, typeFilter]);

  const openModal = (custId?: string) => {
    setCustomerId(custId || customers[0]?.id || '');
    setType(WalletTransactionType.DEPOSIT);
    setAmount('');
    setAdjustmentDirection('credit');
    setPaymentMethod(PAYMENT_METHODS[0]);
    setReference('');
    setDate(todayISO());
    setNotes('');
    setError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const customer = customers.find((c) => c.id === customerId);
    if (!customer) {
      setError('Select a registered customer first.');
      return;
    }
    const rawNum = parseAmountInput(amount);
    if (!Number.isFinite(rawNum) || rawNum <= 0) {
      setError('Enter a valid positive amount.');
      return;
    }
    const signedAmount =
      type === WalletTransactionType.ADJUSTMENT && adjustmentDirection === 'debit'
        ? -Math.abs(rawNum)
        : Math.abs(rawNum);

    setSaving(true);
    try {
      await createWalletTransaction(ownerId, actorEmail, {
        customerId: customer.id,
        customerName: customer.fullName,
        type,
        amount: signedAmount,
        paymentMethod,
        reference,
        date,
        notes,
      });
      onNotify(`Recorded ${type} of ${formatMoney(signedAmount, sym)} for ${customer.fullName}`);
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record wallet entry.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    try {
      await deleteWalletTransaction(ownerId, actorEmail, confirmDelete);
      onNotify('Wallet entry removed');
      setConfirmDelete(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete entry.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#14201C] tracking-tight">
            Customer Wallets
          </h1>
          <p className="text-sm text-[#52615B] mt-1">
            Manually record customer deposits, refunds, and adjustments. Balances update automatically.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openModal()}
          disabled={customers.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0E4B3A] text-white text-sm font-medium hover:bg-[#0A382B] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Record Payment</span>
        </button>
      </div>

      {/* Summary Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E2E6E3] rounded-xl p-5">
          <p className="text-xs text-[#52615B] font-medium">Total Money Received</p>
          <p className="font-mono-num text-2xl font-semibold text-[#14201C] mt-1.5">
            {formatMoney(totals.totalReceived, sym)}
          </p>
        </div>
        <div className="bg-white border border-[#E2E6E3] rounded-xl p-5">
          <p className="text-xs text-[#52615B] font-medium">Available Customer Balances</p>
          <p className="font-mono-num text-2xl font-semibold text-[#15803D] mt-1.5">
            {formatMoney(totals.totalAvailable, sym)}
          </p>
        </div>
        <div className="bg-white border border-[#E2E6E3] rounded-xl p-5">
          <p className="text-xs text-[#52615B] font-medium">Outstanding Customer Debts</p>
          <p className="font-mono-num text-2xl font-semibold text-red-700 mt-1.5">
            {formatMoney(totals.totalDebt, sym)}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#6B7A74] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer, method, or reference..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
            />
          </div>

          {categories.length > 0 && (
            <div className="inline-flex items-center gap-2 bg-white border border-[#E2E6E3] rounded-lg px-2.5 py-1.5">
              <Folder className="w-4 h-4 text-[#52615B] shrink-0" />
              <select
                value={folderFilter}
                onChange={(e) => setFolderFilter(e.target.value)}
                className="text-sm bg-transparent focus:outline-none text-[#14201C] cursor-pointer"
                aria-label="Filter by folder"
              >
                <option value="all">All Folders</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
                <option value={UNCATEGORIZED_FOLDER_ID}>Uncategorized</option>
              </select>
            </div>
          )}
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-[#E9ECEA] rounded-lg self-start">
          {(
            [
              ['all', 'All'],
              [WalletTransactionType.DEPOSIT, 'Deposits'],
              [WalletTransactionType.REFUND, 'Refunds'],
              [WalletTransactionType.ADJUSTMENT, 'Adjustments'],
            ] as ['all' | WalletTransactionType, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTypeFilter(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                typeFilter === key
                  ? 'bg-white text-[#14201C] shadow-xs'
                  : 'text-[#52615B] hover:text-[#14201C]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Transaction History */}
      <div className="bg-white border border-[#E2E6E3] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#F7F8F7] border-b border-[#E2E6E3] text-xs font-medium text-[#52615B]">
                <th className="text-left px-5 py-3">Date</th>
                <th className="text-left px-4 py-3">Customer</th>
                <th className="text-left px-4 py-3">Type</th>
                <th className="text-left px-4 py-3">Method & Reference</th>
                <th className="text-right px-4 py-3">Amount</th>
                <th className="text-right px-5 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E6E3]">
              {filteredTx.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-[#52615B]">
                    {customers.length === 0
                      ? 'Register a customer first before recording wallet payments.'
                      : 'No wallet transactions recorded yet.'}
                  </td>
                </tr>
              ) : (
                filteredTx.map((tx) => {
                  const customer = customers.find((c) => c.id === tx.customerId);
                  const balanceAfter = analyticsByCustomer.get(tx.customerId)?.walletBalance ?? 0;
                  return (
                    <tr key={tx.id} className="hover:bg-[#F7F8F7]/60 transition-colors">
                      <td className="px-5 py-3 text-xs text-[#52615B] whitespace-nowrap">
                        {formatDateDisplay(tx.date)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-medium text-[#14201C]">{tx.customerName}</p>
                        {customerById.get(tx.customerId)?.categoryId &&
                          categoryById.get(customerById.get(tx.customerId)!.categoryId!) && (
                            <p className="inline-flex items-center gap-1.5 text-[11px] text-[#52615B]">
                              <span
                                className="w-1.5 h-1.5 rounded-full"
                                style={{
                                  backgroundColor: categoryById.get(
                                    customerById.get(tx.customerId)!.categoryId!
                                  )!.color,
                                }}
                              />
                              <span>
                                {categoryById.get(customerById.get(tx.customerId)!.categoryId!)!.name}
                              </span>
                            </p>
                          )}
                      </td>
                      <td className="px-4 py-3 text-xs capitalize text-[#52615B] whitespace-nowrap">
                        {tx.type}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-xs text-[#14201C]">{tx.paymentMethod}</p>
                        {tx.reference && (
                          <p className="text-[11px] font-mono text-[#52615B]">{tx.reference}</p>
                        )}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono-num font-semibold whitespace-nowrap ${
                          tx.amount < 0 ? 'text-red-700' : 'text-[#15803D]'
                        }`}
                      >
                        {tx.amount > 0 ? `+${formatMoney(tx.amount, sym)}` : formatMoney(tx.amount, sym)}
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              onOpenDocument({
                                kind: 'receipt',
                                transaction: tx,
                                customer,
                                balanceAfter,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium text-[#0E4B3A] hover:bg-[#E9EFEA] transition-colors cursor-pointer"
                            title="View Branded Receipt"
                          >
                            <Receipt className="w-3.5 h-3.5" />
                            <span>Receipt</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(tx)}
                            className="p-1.5 rounded-md text-[#52615B] hover:bg-red-50 hover:text-red-700 transition-colors cursor-pointer"
                            title="Delete Entry"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Record Wallet Transaction Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Record Wallet Entry"
        subtitle="Customers do not deposit directly — every payment is recorded by you."
        size="md"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#52615B] mb-1">Customer *</label>
            <select
              required
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg bg-white focus:outline-none focus:border-[#0E4B3A]"
            >
              <option value="">Select customer...</option>
              {customers.map((c) => {
                const bal = analyticsByCustomer.get(c.id)?.walletBalance ?? 0;
                return (
                  <option key={c.id} value={c.id}>
                    {c.fullName} ({c.customerCode}) — Bal: {formatMoney(bal, sym)}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#52615B] mb-1">Entry Type *</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as WalletTransactionType)}
                className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg bg-white focus:outline-none focus:border-[#0E4B3A]"
              >
                <option value={WalletTransactionType.DEPOSIT}>Add Money (Deposit)</option>
                <option value={WalletTransactionType.REFUND}>Refund to Wallet</option>
                <option value={WalletTransactionType.ADJUSTMENT}>Manual Adjustment</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52615B] mb-1">Payment Date *</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
              />
            </div>
          </div>

          {type === WalletTransactionType.ADJUSTMENT && (
            <div className="inline-flex items-center gap-1 p-1 bg-[#E9ECEA] rounded-lg">
              <button
                type="button"
                onClick={() => setAdjustmentDirection('credit')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  adjustmentDirection === 'credit' ? 'bg-white text-[#15803D] shadow-xs' : 'text-[#52615B]'
                }`}
              >
                + Credit Wallet
              </button>
              <button
                type="button"
                onClick={() => setAdjustmentDirection('debit')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  adjustmentDirection === 'debit' ? 'bg-white text-red-700 shadow-xs' : 'text-[#52615B]'
                }`}
              >
                − Debit Wallet
              </button>
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#52615B] mb-1">
                Amount ({settings.currencyCode}) *
              </label>
              <input
                type="text"
                inputMode="decimal"
                autoComplete="off"
                required
                value={amount}
                onChange={(e) => setAmount(formatAmountInput(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-num border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
                placeholder="e.g. 1,000 · 100,000 · 5,000,000"
              />
              {Number.isFinite(parseAmountInput(amount)) && parseAmountInput(amount) > 0 ? (
                <p className="text-[11px] font-mono-num text-[#0E4B3A] mt-1">
                  = {formatMoney(parseAmountInput(amount), sym)}
                </p>
              ) : (
                <p className="text-[11px] text-[#52615B] mt-1">
                  Commas add automatically: 1,000 · 100,000 · 5,000,000
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52615B] mb-1">Payment Method *</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg bg-white focus:outline-none focus:border-[#0E4B3A]"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#52615B] mb-1">Payment Reference</label>
            <input
              type="text"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
              placeholder="e.g. TRF-2026-0091"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#52615B] mb-1">Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
              placeholder="Optional payment note..."
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E2E6E3]">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-[#CBD3CE] text-sm font-medium text-[#14201C] hover:bg-[#F1F3F1] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-lg bg-[#0E4B3A] text-white text-sm font-medium hover:bg-[#0A382B] disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Entry'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        title="Delete Wallet Entry"
        size="sm"
      >
        <p className="text-sm text-[#52615B] leading-relaxed">
          Remove this {confirmDelete?.type} of{' '}
          <strong className="font-mono text-[#14201C]">
            {formatMoney(confirmDelete?.amount ?? 0, sym)}
          </strong>{' '}
          for <strong className="text-[#14201C]">{confirmDelete?.customerName}</strong>? Their
          wallet balance will recalculate automatically.
        </p>
        <div className="flex items-center justify-end gap-2.5 mt-6">
          <button
            type="button"
            onClick={() => setConfirmDelete(null)}
            className="px-4 py-2 rounded-lg border border-[#CBD3CE] text-sm font-medium text-[#14201C] hover:bg-[#F1F3F1] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleDelete()}
            className="px-4 py-2 rounded-lg bg-red-700 text-white text-sm font-medium hover:bg-red-800 cursor-pointer"
          >
            Delete Entry
          </button>
        </div>
      </Modal>
    </div>
  );
}
