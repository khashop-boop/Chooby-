import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Database,
  Folder,
  Plus,
  ShoppingBag,
  Users,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  computeCategorySummaries,
  computeCustomerAnalytics,
  computeDashboardSummary,
  formatCompactMoney,
  formatDateDisplay,
  formatMoney,
  getCustomerFolderKey,
  UNCATEGORIZED_FOLDER_ID,
} from '../lib/finance';
import {
  ORDER_STATUS_LIST,
  OrderStatus,
  type BusinessSettings,
  type Category,
  type Customer,
  type Expense,
  type NavTab,
  type Order,
  type WalletTransaction,
} from '../types/models';
import { SafeImage } from '../components/SafeImage';

interface DashboardPageProps {
  settings: BusinessSettings;
  categories: Category[];
  customers: Customer[];
  transactions: WalletTransaction[];
  orders: Order[];
  expenses: Expense[];
  onNavigate: (tab: NavTab) => void;
  onOpenCustomer?: (customerId: string) => void;
  onOpenFolder?: (folderId: string) => void;
  onQuickNewOrder: () => void;
  onQuickRecordPayment: () => void;
  onSeedSampleData: () => Promise<void>;
}

const STATUS_TEXT_COLORS: Record<OrderStatus, string> = {
  [OrderStatus.PENDING]: 'text-amber-800',
  [OrderStatus.PROCESSING]: 'text-sky-800',
  [OrderStatus.PURCHASED]: 'text-indigo-800',
  [OrderStatus.SHIPPED]: 'text-teal-800',
  [OrderStatus.DELIVERED]: 'text-emerald-800',
  [OrderStatus.CANCELLED]: 'text-red-700',
};

export function DashboardPage({
  settings,
  categories,
  customers,
  transactions,
  orders,
  expenses,
  onNavigate,
  onOpenCustomer,
  onOpenFolder,
  onQuickNewOrder,
  onQuickRecordPayment,
  onSeedSampleData,
}: DashboardPageProps) {
  const [seeding, setSeeding] = useState(false);
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const sym = settings.currencySymbol;

  const validCategoryIds = useMemo(() => new Set(categories.map((c) => c.id)), [categories]);

  const folderSummaries = useMemo(
    () => computeCategorySummaries(categories, customers, transactions, orders),
    [categories, customers, transactions, orders]
  );

  const isFilteredByFolder = folderFilter !== 'all';

  const scopedCustomers = useMemo(() => {
    if (!isFilteredByFolder) return customers;
    return customers.filter((c) => getCustomerFolderKey(c, validCategoryIds) === folderFilter);
  }, [customers, isFilteredByFolder, folderFilter, validCategoryIds]);

  const scopedCustomerIds = useMemo(
    () => new Set(scopedCustomers.map((c) => c.id)),
    [scopedCustomers]
  );

  const scopedTransactions = useMemo(() => {
    if (!isFilteredByFolder) return transactions;
    return transactions.filter((t) => scopedCustomerIds.has(t.customerId));
  }, [transactions, isFilteredByFolder, scopedCustomerIds]);

  const scopedOrders = useMemo(() => {
    if (!isFilteredByFolder) return orders;
    return orders.filter((o) => scopedCustomerIds.has(o.customerId));
  }, [orders, isFilteredByFolder, scopedCustomerIds]);

  // Business operating expenses are shared globally (not tied to a single folder)
  const scopedExpenses = useMemo(
    () => (isFilteredByFolder ? [] : expenses),
    [expenses, isFilteredByFolder]
  );

  const summary = useMemo(
    () => computeDashboardSummary(scopedCustomers, scopedTransactions, scopedOrders, scopedExpenses),
    [scopedCustomers, scopedTransactions, scopedOrders, scopedExpenses]
  );

  const customerAnalytics = useMemo(
    () =>
      scopedCustomers
        .map((c) => computeCustomerAnalytics(c, scopedTransactions, scopedOrders))
        .sort((a, b) => a.walletBalance - b.walletBalance),
    [scopedCustomers, scopedTransactions, scopedOrders]
  );

  const debtors = useMemo(
    () => customerAnalytics.filter((c) => c.outstandingDebt > 0).slice(0, 5),
    [customerAnalytics]
  );

  const recentOrders = useMemo(() => scopedOrders.slice(0, 6), [scopedOrders]);

  const statusCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of ORDER_STATUS_LIST) map[s] = 0;
    for (const o of scopedOrders) {
      map[o.status] = (map[o.status] || 0) + 1;
    }
    return map;
  }, [scopedOrders]);

  const chartData = useMemo(() => {
    const buckets: Record<string, { label: string; charges: number; costs: number; expenses: number; profit: number }> = {};

    const ensureBucket = (dateStr: string) => {
      const key = dateStr.slice(0, 7); // YYYY-MM
      if (!buckets[key]) {
        const [y, m] = key.split('-').map(Number);
        const dt = new Date(y, (m || 1) - 1, 1);
        buckets[key] = {
          label: dt.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
          charges: 0,
          costs: 0,
          expenses: 0,
          profit: 0,
        };
      }
      return buckets[key];
    };

    for (const o of scopedOrders) {
      if (o.status === OrderStatus.CANCELLED) continue;
      const b = ensureBucket(o.shoppingDate);
      b.charges += o.totalCustomerCharge;
      b.costs += o.totalPurchaseCost;
    }
    for (const e of scopedExpenses) {
      const b = ensureBucket(e.date);
      b.expenses += e.amount;
    }

    return Object.entries(buckets)
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-6)
      .map(([, val]) => ({
        ...val,
        charges: Math.round(val.charges * 100) / 100,
        costs: Math.round(val.costs * 100) / 100,
        expenses: Math.round(val.expenses * 100) / 100,
        profit: Math.round((val.charges - val.costs - val.expenses) * 100) / 100,
      }));
  }, [scopedOrders, scopedExpenses]);

  const isEmpty =
    customers.length === 0 && orders.length === 0 && transactions.length === 0 && expenses.length === 0;

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await onSeedSampleData();
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#14201C] tracking-tight">
            Owner Overview
          </h1>
          <p className="text-sm text-[#52615B] mt-1">
            Live financial snapshot across customer wallets, shopping orders, and operating profit.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {categories.length > 0 && (
            <div className="inline-flex items-center gap-2 bg-white border border-[#CBD3CE] rounded-lg px-3 py-2">
              <Folder className="w-4 h-4 text-[#0E4B3A] shrink-0" />
              <select
                value={folderFilter}
                onChange={(e) => setFolderFilter(e.target.value)}
                className="text-sm font-medium bg-transparent focus:outline-none text-[#14201C] cursor-pointer"
                aria-label="Filter dashboard by folder"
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
          <button
            type="button"
            onClick={onQuickRecordPayment}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#CBD3CE] bg-white text-sm font-medium text-[#14201C] hover:bg-[#F1F3F1] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Wallet className="w-4 h-4 text-[#0E4B3A]" />
            <span>Record Payment</span>
          </button>
          <button
            type="button"
            onClick={onQuickNewOrder}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0E4B3A] text-white text-sm font-medium hover:bg-[#0A382B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Order</span>
          </button>
        </div>
      </div>

      {/* Empty Workspace Helper */}
      {isEmpty && (
        <div className="bg-white border border-[#E2E6E3] rounded-xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="max-w-xl">
            <h2 className="font-display text-2xl font-semibold text-[#14201C]">
              Your ledger is ready
            </h2>
            <p className="text-sm text-[#52615B] mt-1.5 leading-relaxed">
              Start by registering your first customer and recording a wallet deposit, or load a
              small set of realistic sample records to explore every calculation, chart, invoice,
              and report immediately.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleSeed()}
              disabled={seeding}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#CBD3CE] bg-white text-sm font-medium text-[#14201C] hover:bg-[#F1F3F1] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Database className="w-4 h-4 text-[#0E4B3A]" />
              <span>{seeding ? 'Loading...' : 'Load Sample Data'}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('customers')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0E4B3A] text-white text-sm font-medium hover:bg-[#0A382B] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Users className="w-4 h-4" />
              <span>Add First Customer</span>
            </button>
          </div>
        </div>
      )}

      {/* Primary Hero Profit Strip (Net Profit, Gross Profit, Money Received, Outstanding Debt) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-[#0E4B3A] text-white rounded-xl p-5">
          <p className="text-xs text-white/75 font-medium">
            {isFilteredByFolder ? 'Folder Profit' : 'Net Profit'}
          </p>
          <p className="font-mono-num text-2xl sm:text-3xl font-semibold mt-2 tracking-tight">
            {formatMoney(isFilteredByFolder ? summary.totalGrossProfit : summary.netProfit, sym)}
          </p>
          <p className="text-xs text-white/75 mt-2">
            {isFilteredByFolder
              ? 'Folder gross profit (shared expenses excluded)'
              : 'Gross profit minus operating expenses'}
          </p>
        </div>

        <div className="bg-white border border-[#E2E6E3] rounded-xl p-5">
          <p className="text-xs text-[#52615B] font-medium">Total Gross Profit</p>
          <p
            className={`font-mono-num text-2xl sm:text-3xl font-semibold mt-2 tracking-tight ${
              summary.totalGrossProfit < 0 ? 'text-red-700' : 'text-[#14201C]'
            }`}
          >
            {formatMoney(summary.totalGrossProfit, sym)}
          </p>
          <p className="text-xs text-[#52615B] mt-2">
            Customer charges minus purchase costs
          </p>
        </div>

        <div className="bg-white border border-[#E2E6E3] rounded-xl p-5">
          <p className="text-xs text-[#52615B] font-medium">Total Money Received</p>
          <p className="font-mono-num text-2xl sm:text-3xl font-semibold text-[#14201C] mt-2 tracking-tight">
            {formatMoney(summary.totalMoneyReceived, sym)}
          </p>
          <p className="text-xs text-[#52615B] mt-2">
            Cumulative customer wallet deposits
          </p>
        </div>

        <div className="bg-white border border-[#E2E6E3] rounded-xl p-5">
          <p className="text-xs text-[#52615B] font-medium">Outstanding Customer Debts</p>
          <p
            className={`font-mono-num text-2xl sm:text-3xl font-semibold mt-2 tracking-tight ${
              summary.outstandingCustomerDebts > 0 ? 'text-red-700' : 'text-[#14201C]'
            }`}
          >
            {formatMoney(summary.outstandingCustomerDebts, sym)}
          </p>
          <p className="text-xs text-[#52615B] mt-2">
            Negative customer wallet balances
          </p>
        </div>
      </div>

      {/* Secondary Complete Metrics Grid (all remaining required owner metrics) */}
      <div className="bg-white border border-[#E2E6E3] rounded-xl grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 divide-y md:divide-y-0 md:divide-x divide-[#E2E6E3]">
        <div className="p-4">
          <p className="text-xs text-[#52615B]">Total Customers</p>
          <p className="font-mono-num text-lg font-semibold text-[#14201C] mt-1">
            {summary.totalCustomers}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-[#52615B]">Shopping Charges</p>
          <p className="font-mono-num text-lg font-semibold text-[#14201C] mt-1">
            {formatCompactMoney(summary.totalCustomerCharges, sym)}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-[#52615B]">Purchase Costs</p>
          <p className="font-mono-num text-lg font-semibold text-[#14201C] mt-1">
            {formatCompactMoney(summary.totalActualPurchaseCosts, sym)}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-[#52615B]">Operating Expenses</p>
          <p className="font-mono-num text-lg font-semibold text-[#14201C] mt-1">
            {formatCompactMoney(summary.totalOperatingExpenses, sym)}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-[#52615B]">Available Balances</p>
          <p className="font-mono-num text-lg font-semibold text-[#15803D] mt-1">
            {formatCompactMoney(summary.availableCustomerBalances, sym)}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-[#52615B]">Pending Orders</p>
          <p className="font-mono-num text-lg font-semibold text-amber-800 mt-1">
            {summary.pendingOrders}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-[#52615B]">Completed Orders</p>
          <p className="font-mono-num text-lg font-semibold text-[#0E4B3A] mt-1">
            {summary.completedOrders}
          </p>
        </div>
      </div>

      {/* Performance by Folder / Category */}
      {folderSummaries.length > 0 && folderFilter === 'all' && (
        <div className="bg-white border border-[#E2E6E3] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E2E6E3] flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#14201C]">
                Performance by Folder
              </h2>
              <p className="text-xs text-[#52615B] mt-0.5">
                Money received, charges, profit earned, and debt grouped by your category folders
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('customers')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0E4B3A] hover:underline cursor-pointer whitespace-nowrap"
            >
              <span>Manage folders</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#F7F8F7] border-b border-[#E2E6E3] text-xs font-medium text-[#52615B]">
                  <th className="text-left px-5 py-3">Folder</th>
                  <th className="text-right px-4 py-3">Clients</th>
                  <th className="text-right px-4 py-3">Orders</th>
                  <th className="text-right px-4 py-3">Money Received</th>
                  <th className="text-right px-4 py-3">Charges</th>
                  <th className="text-right px-4 py-3">Profit Earned</th>
                  <th className="text-right px-5 py-3">Balances / Debt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E6E3]">
                {folderSummaries.map((folder) => (
                  <tr
                    key={folder.id}
                    onClick={() =>
                      onOpenFolder ? onOpenFolder(folder.id) : onNavigate('customers')
                    }
                    className="hover:bg-[#F7F8F7]/70 transition-colors cursor-pointer"
                  >
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-7 h-7 rounded-md flex items-center justify-center text-white shrink-0"
                          style={{ backgroundColor: folder.color }}
                        >
                          <Folder className="w-3.5 h-3.5" />
                        </span>
                        <div className="min-w-0">
                          <p className="font-medium text-[#14201C] truncate">{folder.name}</p>
                          {folder.description && (
                            <p className="text-[11px] text-[#52615B] truncate max-w-[220px]">
                              {folder.description}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-[#52615B]">
                      {folder.customerCount}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-[#52615B]">
                      {folder.activeOrders}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-[#14201C] whitespace-nowrap">
                      {formatMoney(folder.totalMoneyReceived, sym)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-[#14201C] whitespace-nowrap">
                      {formatMoney(folder.totalCustomerCharges, sym)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num font-semibold text-[#15803D] whitespace-nowrap">
                      {formatMoney(folder.totalGrossProfit, sym)}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <p className="font-mono-num text-xs font-semibold text-[#0E4B3A]">
                        {formatMoney(folder.availableBalances, sym)}
                      </p>
                      {folder.outstandingDebts > 0 && (
                        <p className="font-mono-num text-[11px] text-red-700">
                          -{formatMoney(folder.outstandingDebts, sym)} debt
                        </p>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Analytics Row: Financial Trend Chart + Status & Debt Watchlist */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-8 bg-white border border-[#E2E6E3] rounded-xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-4 mb-5">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#14201C]">
                Revenue, Costs & Net Profit
              </h2>
              <p className="text-xs text-[#52615B] mt-0.5">Monthly summary of non-cancelled orders and expenses</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0E4B3A] hover:underline cursor-pointer whitespace-nowrap"
            >
              <span>Full reports</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {chartData.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center text-sm text-[#52615B] bg-[#F7F8F7] rounded-lg">
              <ShoppingBag className="w-6 h-6 text-[#9AA7A0] mb-2" />
              <p>Chart appears once you create shopping orders or record expenses.</p>
            </div>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E6E3" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#52615B' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#52615B' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => formatCompactMoney(Number(v), sym)}
                  />
                  <Tooltip
                    formatter={(value) => formatMoney(Number(value), sym)}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#E2E6E3',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="charges" name="Customer Charges" fill="#0E4B3A" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="costs" name="Purchase Costs" fill="#A68A4F" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expenses" name="Expenses" fill="#CBD3CE" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="profit" name="Net Profit" fill="#15803D" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="xl:col-span-4 space-y-6">
          {/* Customer Debt Watchlist */}
          <div className="bg-white border border-[#E2E6E3] rounded-xl p-5">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h2 className="font-display text-xl font-semibold text-[#14201C]">
                Customer Balances Due
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('wallets')}
                className="text-xs font-medium text-[#0E4B3A] hover:underline cursor-pointer"
              >
                Wallets
              </button>
            </div>
            {debtors.length === 0 ? (
              <p className="text-xs text-[#52615B] py-4 text-center bg-[#F7F8F7] rounded-lg">
                All customer wallets are settled or in credit.
              </p>
            ) : (
              <div className="divide-y divide-[#E2E6E3]">
                {debtors.map((d) => (
                  <div key={d.customer.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#14201C] truncate">
                        {d.customer.fullName}
                      </p>
                      <p className="text-xs text-[#52615B] font-mono">
                        {d.customer.customerCode}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono-num text-sm font-semibold text-red-700">
                        -{formatMoney(d.outstandingDebt, sym)}
                      </p>
                      <p className="text-[11px] text-red-700">Debt owing</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Order Pipeline Summary */}
          <div className="bg-white border border-[#E2E6E3] rounded-xl p-5">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h2 className="font-display text-xl font-semibold text-[#14201C]">
                Order Pipeline
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('customers')}
                className="text-xs font-medium text-[#0E4B3A] hover:underline cursor-pointer"
              >
                Customers
              </button>
            </div>
            <div className="grid grid-cols-2 gap-x-6 gap-y-2.5 text-sm">
              {ORDER_STATUS_LIST.map((status) => (
                <div
                  key={status}
                  className="flex items-center justify-between py-1 border-b border-[#F1F3F1]"
                >
                  <span className={`text-xs font-medium ${STATUS_TEXT_COLORS[status]}`}>
                    {status}
                  </span>
                  <span className="font-mono-num text-xs font-semibold text-[#14201C]">
                    {statusCounts[status] || 0}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Recent Orders Ledger */}
      <div className="bg-white border border-[#E2E6E3] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E6E3] flex items-center justify-between gap-4">
          <h2 className="font-display text-2xl font-semibold text-[#14201C]">Recent Orders</h2>
          <button
            type="button"
            onClick={() => onNavigate('customers')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0E4B3A] hover:underline cursor-pointer"
          >
            <span>Open customers</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#F7F8F7] border-b border-[#E2E6E3] text-xs font-medium text-[#52615B]">
                <th className="text-left px-5 py-3">Order</th>
                <th className="text-left px-4 py-3">Customer</th>
                <th className="text-left px-4 py-3">Date</th>
                <th className="text-right px-4 py-3">Charge</th>
                <th className="text-right px-4 py-3">Profit</th>
                <th className="text-left px-5 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E6E3]">
              {recentOrders.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-[#52615B]">
                    No orders recorded yet. Click &ldquo;New Order&rdquo; to create your first shopping order.
                  </td>
                </tr>
              ) : (
                recentOrders.map((order) => (
                  <tr
                    key={order.id}
                    onClick={() =>
                      onOpenCustomer
                        ? onOpenCustomer(order.customerId)
                        : onNavigate('customers')
                    }
                    className="hover:bg-[#F7F8F7]/60 transition-colors cursor-pointer"
                  >
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <SafeImage
                          src={order.productImageUrl}
                          alt={order.productName}
                          className="w-9 h-9 rounded-md object-cover border border-[#E2E6E3]"
                        />
                        <div className="min-w-0">
                          <p className="font-medium text-[#14201C] truncate max-w-[220px]">
                            {order.productName}
                          </p>
                          <p className="text-xs font-mono text-[#52615B]">
                            {order.orderNumber} · Qty {order.quantity}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[#14201C] whitespace-nowrap">{order.customerName}</td>
                    <td className="px-4 py-3 text-xs text-[#52615B] whitespace-nowrap">
                      {formatDateDisplay(order.shoppingDate)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-[#14201C] whitespace-nowrap">
                      {formatMoney(order.totalCustomerCharge, sym)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono-num font-medium whitespace-nowrap ${
                        order.status === OrderStatus.CANCELLED
                          ? 'text-[#52615B] line-through'
                          : order.totalProfit < 0
                            ? 'text-red-700'
                            : 'text-[#15803D]'
                      }`}
                    >
                      {formatMoney(order.totalProfit, sym)}
                    </td>
                    <td className={`px-5 py-3 text-xs font-semibold whitespace-nowrap ${STATUS_TEXT_COLORS[order.status]}`}>
                      {order.status}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
