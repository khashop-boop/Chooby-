import { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Folder } from 'lucide-react';
import {
  exportBusinessReportExcel,
  exportBusinessReportPdf,
} from '../lib/exports';
import {
  computeCategorySummaries,
  computeCustomerAnalytics,
  computeDashboardSummary,
  formatDateDisplay,
  formatMoney,
  getCustomerFolderKey,
  getPeriodRange,
  isDateInRange,
  UNCATEGORIZED_FOLDER_ID,
} from '../lib/finance';
import { todayISO } from '../lib/validation';
import type {
  BusinessSettings,
  Category,
  Customer,
  Expense,
  Order,
  ReportPeriod,
  WalletTransaction,
} from '../types/models';

interface ReportsPageProps {
  settings: BusinessSettings;
  categories: Category[];
  customers: Customer[];
  transactions: WalletTransaction[];
  orders: Order[];
  expenses: Expense[];
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

const PERIODS: { key: ReportPeriod; label: string }[] = [
  { key: 'daily', label: 'Daily' },
  { key: 'weekly', label: 'Weekly' },
  { key: 'monthly', label: 'Monthly' },
  { key: 'yearly', label: 'Yearly' },
];

export function ReportsPage({
  settings,
  categories,
  customers,
  transactions,
  orders,
  expenses,
  onNotify,
}: ReportsPageProps) {
  const sym = settings.currencySymbol;
  const [period, setPeriod] = useState<ReportPeriod>('monthly');
  const [anchorDate, setAnchorDate] = useState(todayISO());
  const [folderFilter, setFolderFilter] = useState<string>('all');

  const range = useMemo(() => getPeriodRange(period, anchorDate), [period, anchorDate]);
  const validCategoryIds = useMemo(() => new Set(categories.map((c) => c.id)), [categories]);

  const folderLabel = useMemo(() => {
    if (folderFilter === 'all') return 'All Folders';
    if (folderFilter === UNCATEGORIZED_FOLDER_ID) return 'Uncategorized';
    return categories.find((c) => c.id === folderFilter)?.name || 'All Folders';
  }, [folderFilter, categories]);

  const scoped = useMemo(() => {
    const isFolderFiltered = folderFilter !== 'all';
    const scopedCustomers = isFolderFiltered
      ? customers.filter((c) => getCustomerFolderKey(c, validCategoryIds) === folderFilter)
      : customers;
    const scopedCustomerIds = new Set(scopedCustomers.map((c) => c.id));

    const periodOrders = orders.filter(
      (o) =>
        isDateInRange(o.shoppingDate, range.start, range.end) &&
        (!isFolderFiltered || scopedCustomerIds.has(o.customerId))
    );
    const periodTx = transactions.filter(
      (t) =>
        isDateInRange(t.date, range.start, range.end) &&
        (!isFolderFiltered || scopedCustomerIds.has(t.customerId))
    );
    const periodExpenses = isFolderFiltered
      ? []
      : expenses.filter((e) => isDateInRange(e.date, range.start, range.end));

    const summary = computeDashboardSummary(
      scopedCustomers,
      periodTx,
      periodOrders,
      periodExpenses
    );

    const allTimeBalances = new Map(
      scopedCustomers.map((c) => [c.id, computeCustomerAnalytics(c, transactions, orders)])
    );
    const periodCustomerRows = scopedCustomers.map((c) => {
      const p = computeCustomerAnalytics(c, periodTx, periodOrders);
      const all = allTimeBalances.get(c.id)!;
      return {
        ...p,
        walletBalance: all.walletBalance,
        outstandingDebt: all.outstandingDebt,
        availableCredit: all.availableCredit,
      };
    });
    const totalDebtAll = Array.from(allTimeBalances.values()).reduce(
      (sum, a) => sum + a.outstandingDebt,
      0
    );
    const totalAvailAll = Array.from(allTimeBalances.values()).reduce(
      (sum, a) => sum + a.availableCredit,
      0
    );

    const folderRows = computeCategorySummaries(
      isFolderFiltered ? categories.filter((c) => c.id === folderFilter) : categories,
      scopedCustomers,
      periodTx,
      periodOrders,
      transactions,
      orders
    );

    return {
      isFolderFiltered,
      periodOrders,
      periodTx,
      periodExpenses,
      folderRows,
      summary: {
        ...summary,
        outstandingCustomerDebts: totalDebtAll,
        availableCustomerBalances: totalAvailAll,
      },
      customerRows: periodCustomerRows,
    };
  }, [categories, customers, transactions, orders, expenses, range, folderFilter, validCategoryIds]);

  const handleExportPdf = () => {
    try {
      exportBusinessReportPdf({
        settings,
        periodLabel: range.label,
        folderLabel,
        summary: scoped.summary,
        categoryRows: scoped.folderRows,
        customerRows: scoped.customerRows,
        orders: scoped.periodOrders,
        expenses: scoped.periodExpenses,
      });
      onNotify(`Exported PDF report for ${range.label}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'PDF export failed.', 'error');
    }
  };

  const handleExportExcel = () => {
    try {
      exportBusinessReportExcel({
        settings,
        periodLabel: range.label,
        folderLabel,
        summary: scoped.summary,
        categoryRows: scoped.folderRows,
        customerRows: scoped.customerRows,
        orders: scoped.periodOrders,
        transactions: scoped.periodTx,
        expenses: scoped.periodExpenses,
      });
      onNotify(`Exported Excel workbook for ${range.label}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Excel export failed.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#14201C] tracking-tight">
            Business Reports
          </h1>
          <p className="text-sm text-[#52615B] mt-1">
            Generate daily, weekly, monthly, and yearly statements and export to PDF or Excel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#CBD3CE] bg-white text-sm font-medium text-[#14201C] hover:bg-[#F1F3F1] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#0E4B3A]" />
            <span>Export Excel</span>
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0E4B3A] text-white text-sm font-medium hover:bg-[#0A382B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Export PDF</span>
          </button>
        </div>
      </div>

      {/* Period Selector */}
      <div className="bg-white border border-[#E2E6E3] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 p-1 bg-[#E9ECEA] rounded-lg self-start">
          {PERIODS.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => setPeriod(p.key)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                period === p.key ? 'bg-white text-[#14201C] shadow-xs' : 'text-[#52615B]'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {categories.length > 0 && (
            <div className="inline-flex items-center gap-2 bg-[#F7F8F7] border border-[#E2E6E3] rounded-lg px-2.5 py-1.5">
              <Folder className="w-3.5 h-3.5 text-[#0E4B3A] shrink-0" />
              <select
                value={folderFilter}
                onChange={(e) => setFolderFilter(e.target.value)}
                className="text-xs font-medium bg-transparent focus:outline-none text-[#14201C] cursor-pointer"
                aria-label="Filter report by folder"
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
          <span className="text-xs font-medium text-[#52615B] whitespace-nowrap">{range.label}</span>
          <input
            type="date"
            value={anchorDate}
            onChange={(e) => setAnchorDate(e.target.value)}
            className="px-3 py-1.5 text-xs border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
          />
        </div>
      </div>

      {/* Profit & Loss Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2E6E3] rounded-xl p-5">
          <p className="text-xs text-[#52615B]">Sales (Customer Charges)</p>
          <p className="font-mono-num text-2xl font-semibold text-[#14201C] mt-1.5">
            {formatMoney(scoped.summary.totalCustomerCharges, sym)}
          </p>
        </div>
        <div className="bg-white border border-[#E2E6E3] rounded-xl p-5">
          <p className="text-xs text-[#52615B]">Actual Purchase Costs</p>
          <p className="font-mono-num text-2xl font-semibold text-[#14201C] mt-1.5">
            {formatMoney(scoped.summary.totalActualPurchaseCosts, sym)}
          </p>
        </div>
        <div className="bg-white border border-[#E2E6E3] rounded-xl p-5">
          <p className="text-xs text-[#52615B]">Gross Profit</p>
          <p className="font-mono-num text-2xl font-semibold text-[#15803D] mt-1.5">
            {formatMoney(scoped.summary.totalGrossProfit, sym)}
          </p>
        </div>
        <div className="bg-[#0E4B3A] text-white rounded-xl p-5">
          <p className="text-xs text-white/75">Net Profit (After Expenses)</p>
          <p className="font-mono-num text-2xl font-semibold mt-1.5">
            {formatMoney(scoped.summary.netProfit, sym)}
          </p>
        </div>
      </div>

      <div className="bg-white border border-[#E2E6E3] rounded-xl grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E6E3]">
        <div className="p-4">
          <p className="text-xs text-[#52615B]">Money Received</p>
          <p className="font-mono-num text-base font-semibold text-[#14201C] mt-1">
            {formatMoney(scoped.summary.totalMoneyReceived, sym)}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-[#52615B]">Operating Expenses</p>
          <p className="font-mono-num text-base font-semibold text-[#14201C] mt-1">
            {formatMoney(scoped.summary.totalOperatingExpenses, sym)}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-[#52615B]">Available Balances</p>
          <p className="font-mono-num text-base font-semibold text-[#15803D] mt-1">
            {formatMoney(scoped.summary.availableCustomerBalances, sym)}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-[#52615B]">Outstanding Debts</p>
          <p className="font-mono-num text-base font-semibold text-red-700 mt-1">
            {formatMoney(scoped.summary.outstandingCustomerDebts, sym)}
          </p>
        </div>
      </div>

      {/* Folder Breakdown Table */}
      {scoped.folderRows.length > 0 && (
        <div className="bg-white border border-[#E2E6E3] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E2E6E3]">
            <h2 className="font-display text-2xl font-semibold text-[#14201C]">
              Performance by Folder
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#F7F8F7] border-b border-[#E2E6E3] text-xs font-medium text-[#52615B]">
                  <th className="text-left px-5 py-3">Folder</th>
                  <th className="text-right px-4 py-3">Clients</th>
                  <th className="text-right px-4 py-3">Orders</th>
                  <th className="text-right px-4 py-3">Payments</th>
                  <th className="text-right px-4 py-3">Charges</th>
                  <th className="text-right px-4 py-3">Costs</th>
                  <th className="text-right px-4 py-3">Profit</th>
                  <th className="text-right px-5 py-3">Debt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E6E3]">
                {scoped.folderRows.map((cat) => (
                  <tr key={cat.id}>
                    <td className="px-5 py-3">
                      <div className="inline-flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: cat.color }}
                        />
                        <span className="font-medium text-[#14201C]">{cat.name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num">{cat.customerCount}</td>
                    <td className="px-4 py-3 text-right font-mono-num">{cat.activeOrders}</td>
                    <td className="px-4 py-3 text-right font-mono-num">
                      {formatMoney(cat.totalMoneyReceived, sym)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num">
                      {formatMoney(cat.totalCustomerCharges, sym)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-[#52615B]">
                      {formatMoney(cat.totalActualPurchaseCosts, sym)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num font-semibold text-[#15803D]">
                      {formatMoney(cat.totalGrossProfit, sym)}
                    </td>
                    <td
                      className={`px-5 py-3 text-right font-mono-num font-semibold ${
                        cat.outstandingDebts > 0 ? 'text-red-700' : 'text-[#52615B]'
                      }`}
                    >
                      {formatMoney(cat.outstandingDebts, sym)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Customer Performance Table */}
      <div className="bg-white border border-[#E2E6E3] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E6E3]">
          <h2 className="font-display text-2xl font-semibold text-[#14201C]">
            Customer Performance
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#F7F8F7] border-b border-[#E2E6E3] text-xs font-medium text-[#52615B]">
                <th className="text-left px-5 py-3">Customer</th>
                <th className="text-right px-4 py-3">Orders</th>
                <th className="text-right px-4 py-3">Payments</th>
                <th className="text-right px-4 py-3">Charges</th>
                <th className="text-right px-4 py-3">Costs</th>
                <th className="text-right px-4 py-3">Profit</th>
                <th className="text-right px-5 py-3">Current Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E6E3]">
              {scoped.customerRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-[#52615B]">
                    No customer records available yet.
                  </td>
                </tr>
              ) : (
                scoped.customerRows.map((row) => (
                  <tr key={row.customer.id}>
                    <td className="px-5 py-3">
                      <p className="font-medium text-[#14201C]">{row.customer.fullName}</p>
                      <p className="text-xs font-mono text-[#52615B]">{row.customer.customerCode}</p>
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num">{row.totalOrders}</td>
                    <td className="px-4 py-3 text-right font-mono-num">
                      {formatMoney(row.totalPayments, sym)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num">
                      {formatMoney(row.totalMoneySpent, sym)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-[#52615B]">
                      {formatMoney(row.totalPurchaseCosts, sym)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num font-medium text-[#15803D]">
                      {formatMoney(row.totalProfitEarned, sym)}
                    </td>
                    <td
                      className={`px-5 py-3 text-right font-mono-num font-semibold ${
                        row.walletBalance < 0 ? 'text-red-700' : 'text-[#0E4B3A]'
                      }`}
                    >
                      {formatMoney(row.walletBalance, sym)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Period Orders & Expenses Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-[#E2E6E3] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E2E6E3] flex items-center justify-between">
            <h3 className="font-display text-xl font-semibold text-[#14201C]">Orders in Period</h3>
            <span className="text-xs font-mono text-[#52615B]">{scoped.periodOrders.length}</span>
          </div>
          <div className="divide-y divide-[#F1F3F1] max-h-80 overflow-y-auto">
            {scoped.periodOrders.length === 0 ? (
              <p className="px-5 py-8 text-center text-xs text-[#52615B]">No orders in this period.</p>
            ) : (
              scoped.periodOrders.map((o) => (
                <div key={o.id} className="px-5 py-3 flex items-center justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-[#14201C] truncate">{o.productName}</p>
                    <p className="text-xs text-[#52615B]">
                      {o.orderNumber} · {o.customerName} · {o.status}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono-num text-[#14201C]">
                      {formatMoney(o.totalCustomerCharge, sym)}
                    </p>
                    <p className="font-mono-num text-[11px] text-[#15803D]">
                      +{formatMoney(o.totalProfit, sym)}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white border border-[#E2E6E3] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E2E6E3] flex items-center justify-between">
            <h3 className="font-display text-xl font-semibold text-[#14201C]">Expenses in Period</h3>
            <span className="text-xs font-mono text-[#52615B]">{scoped.periodExpenses.length}</span>
          </div>
          <div className="divide-y divide-[#F1F3F1] max-h-80 overflow-y-auto">
            {scoped.periodExpenses.length === 0 ? (
              <p className="px-5 py-8 text-center text-xs text-[#52615B]">No expenses in this period.</p>
            ) : (
              scoped.periodExpenses.map((e) => (
                <div key={e.id} className="px-5 py-3 flex items-center justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-[#14201C] truncate">{e.title}</p>
                    <p className="text-xs text-[#52615B]">
                      {e.category} · {formatDateDisplay(e.date)}
                    </p>
                  </div>
                  <p className="font-mono-num font-medium text-[#14201C] shrink-0">
                    {formatMoney(e.amount, sym)}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
