import {
  OrderStatus,
  WalletTransactionType,
  type Category,
  type CategorySummary,
  type Customer,
  type CustomerAnalytics,
  type DashboardSummary,
  type Expense,
  type Order,
  type ReportPeriod,
  type StatementEntry,
  type WalletTransaction,
} from '../types/models';

export const UNCATEGORIZED_FOLDER_ID = '__uncategorized__';

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatMoney(amount: number, symbol = '₦'): string {
  const rounded = roundMoney(amount);
  const abs = Math.abs(rounded);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return rounded < 0 ? `-${symbol}${formatted}` : `${symbol}${formatted}`;
}

export function formatCompactMoney(amount: number, symbol = '₦'): string {
  const rounded = roundMoney(amount);
  const abs = Math.abs(rounded);
  const sign = rounded < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}${symbol}${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}${symbol}${(abs / 1_000).toFixed(1)}k`;
  return formatMoney(rounded, symbol);
}

export function formatDateDisplay(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '—';
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function computeOrderFinancials(
  quantity: number,
  unitPurchaseCost: number,
  unitSellingPrice: number
) {
  const qty = Math.max(0, Number(quantity) || 0);
  const cost = Math.max(0, Number(unitPurchaseCost) || 0);
  const sell = Math.max(0, Number(unitSellingPrice) || 0);

  const totalPurchaseCost = roundMoney(qty * cost);
  const totalCustomerCharge = roundMoney(qty * sell);
  const profitPerProduct = roundMoney(sell - cost);
  const totalProfit = roundMoney(totalCustomerCharge - totalPurchaseCost);

  return {
    quantity: qty,
    unitPurchaseCost: roundMoney(cost),
    unitSellingPrice: roundMoney(sell),
    totalPurchaseCost,
    totalCustomerCharge,
    profitPerProduct,
    totalProfit,
  };
}

export function computeCustomerAnalytics(
  customer: Customer,
  transactions: WalletTransaction[],
  orders: Order[]
): CustomerAnalytics {
  const custTx = transactions.filter((t) => t.customerId === customer.id);
  const custOrders = orders.filter((o) => o.customerId === customer.id);

  let totalPayments = 0;
  let totalRefundsAndAdjustments = 0;

  for (const tx of custTx) {
    if (tx.type === WalletTransactionType.DEPOSIT) {
      totalPayments += tx.amount;
    } else {
      totalRefundsAndAdjustments += tx.amount;
    }
  }

  let totalOrders = 0;
  let cancelledOrders = 0;
  let totalMoneySpent = 0;
  let totalPurchaseCosts = 0;

  for (const order of custOrders) {
    if (order.status === OrderStatus.CANCELLED) {
      cancelledOrders += 1;
      continue;
    }
    totalOrders += 1;
    totalMoneySpent += order.totalCustomerCharge;
    totalPurchaseCosts += order.totalPurchaseCost;
  }

  totalPayments = roundMoney(totalPayments);
  totalRefundsAndAdjustments = roundMoney(totalRefundsAndAdjustments);
  totalMoneySpent = roundMoney(totalMoneySpent);
  totalPurchaseCosts = roundMoney(totalPurchaseCosts);

  const totalProfitEarned = roundMoney(totalMoneySpent - totalPurchaseCosts);
  // Formula: Balance = Total money received - Total customer charges + refunds and adjustments
  const walletBalance = roundMoney(totalPayments - totalMoneySpent + totalRefundsAndAdjustments);
  const outstandingDebt = walletBalance < 0 ? roundMoney(Math.abs(walletBalance)) : 0;
  const availableCredit = walletBalance > 0 ? roundMoney(walletBalance) : 0;

  return {
    customer,
    totalPayments,
    totalRefundsAndAdjustments,
    totalOrders,
    cancelledOrders,
    totalMoneySpent,
    totalPurchaseCosts,
    totalProfitEarned,
    walletBalance,
    outstandingDebt,
    availableCredit,
  };
}

export function computeDashboardSummary(
  customers: Customer[],
  transactions: WalletTransaction[],
  orders: Order[],
  expenses: Expense[]
): DashboardSummary {
  let totalMoneyReceived = 0;
  for (const tx of transactions) {
    if (tx.type === WalletTransactionType.DEPOSIT) {
      totalMoneyReceived += tx.amount;
    }
  }

  let totalCustomerCharges = 0;
  let totalActualPurchaseCosts = 0;
  let pendingOrders = 0;
  let completedOrders = 0;
  let activeOrdersCount = 0;
  let cancelledOrdersCount = 0;

  for (const order of orders) {
    if (order.status === OrderStatus.CANCELLED) {
      cancelledOrdersCount += 1;
      continue;
    }
    activeOrdersCount += 1;
    totalCustomerCharges += order.totalCustomerCharge;
    totalActualPurchaseCosts += order.totalPurchaseCost;
    if (order.status === OrderStatus.PENDING || order.status === OrderStatus.PROCESSING) {
      pendingOrders += 1;
    }
    if (order.status === OrderStatus.DELIVERED) {
      completedOrders += 1;
    }
  }

  let totalOperatingExpenses = 0;
  for (const exp of expenses) {
    totalOperatingExpenses += exp.amount;
  }

  let outstandingCustomerDebts = 0;
  let availableCustomerBalances = 0;

  for (const customer of customers) {
    const a = computeCustomerAnalytics(customer, transactions, orders);
    if (a.walletBalance < 0) {
      outstandingCustomerDebts += Math.abs(a.walletBalance);
    } else if (a.walletBalance > 0) {
      availableCustomerBalances += a.walletBalance;
    }
  }

  totalMoneyReceived = roundMoney(totalMoneyReceived);
  totalCustomerCharges = roundMoney(totalCustomerCharges);
  totalActualPurchaseCosts = roundMoney(totalActualPurchaseCosts);
  totalOperatingExpenses = roundMoney(totalOperatingExpenses);
  const totalGrossProfit = roundMoney(totalCustomerCharges - totalActualPurchaseCosts);
  const netProfit = roundMoney(totalGrossProfit - totalOperatingExpenses);

  return {
    totalCustomers: customers.length,
    totalMoneyReceived,
    totalCustomerCharges,
    totalActualPurchaseCosts,
    totalGrossProfit,
    totalOperatingExpenses,
    netProfit,
    outstandingCustomerDebts: roundMoney(outstandingCustomerDebts),
    availableCustomerBalances: roundMoney(availableCustomerBalances),
    pendingOrders,
    completedOrders,
    activeOrdersCount,
    cancelledOrdersCount,
  };
}

function timestampToMs(val: unknown): number {
  if (!val) return 0;
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'object' && val !== null && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export function buildCustomerStatement(
  customerId: string,
  transactions: WalletTransaction[],
  orders: Order[]
): StatementEntry[] {
  const entries: Omit<StatementEntry, 'runningBalance'>[] = [];

  for (const tx of transactions) {
    if (tx.customerId !== customerId) continue;
    const isPositive = tx.amount >= 0;
    const typeLabel =
      tx.type === WalletTransactionType.DEPOSIT
        ? `Payment (${tx.paymentMethod})`
        : tx.type === WalletTransactionType.REFUND
          ? `Refund (${tx.paymentMethod})`
          : `Adjustment (${tx.paymentMethod})`;

    entries.push({
      id: `tx_${tx.id}`,
      date: tx.date,
      sortTime: timestampToMs(tx.createdAt),
      entryType: tx.type,
      reference: tx.reference || tx.type.toUpperCase(),
      description: tx.notes ? `${typeLabel} — ${tx.notes}` : typeLabel,
      credit: isPositive ? roundMoney(tx.amount) : 0,
      debit: isPositive ? 0 : roundMoney(Math.abs(tx.amount)),
    });
  }

  for (const order of orders) {
    if (order.customerId !== customerId || order.status === OrderStatus.CANCELLED) continue;
    entries.push({
      id: `ord_${order.id}`,
      date: order.shoppingDate,
      sortTime: timestampToMs(order.createdAt),
      entryType: 'order',
      reference: order.orderNumber,
      description: `${order.productName} × ${order.quantity}`,
      credit: 0,
      debit: roundMoney(order.totalCustomerCharge),
      status: order.status,
    });
  }

  // Chronological ascending order for running balance
  entries.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.sortTime - b.sortTime;
  });

  let balance = 0;
  return entries.map((entry) => {
    balance = roundMoney(balance + entry.credit - entry.debit);
    return {
      ...entry,
      runningBalance: balance,
    };
  });
}

export function getPeriodRange(period: ReportPeriod, anchorDate: string): {
  start: string;
  end: string;
  label: string;
} {
  const [y, m, d] = (anchorDate || '2026-01-01').split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);

  const toISO = (dateObj: Date) => {
    const yy = dateObj.getFullYear();
    const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
    const dd = String(dateObj.getDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
  };

  if (period === 'daily') {
    const iso = toISO(dt);
    return {
      start: iso,
      end: iso,
      label: dt.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }),
    };
  }

  if (period === 'weekly') {
    const day = dt.getDay(); // 0 = Sun
    const diffToMon = (day + 6) % 7;
    const startDt = new Date(dt);
    startDt.setDate(dt.getDate() - diffToMon);
    const endDt = new Date(startDt);
    endDt.setDate(startDt.getDate() + 6);
    return {
      start: toISO(startDt),
      end: toISO(endDt),
      label: `${startDt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${endDt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`,
    };
  }

  if (period === 'monthly') {
    const startDt = new Date(dt.getFullYear(), dt.getMonth(), 1);
    const endDt = new Date(dt.getFullYear(), dt.getMonth() + 1, 0);
    return {
      start: toISO(startDt),
      end: toISO(endDt),
      label: startDt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
    };
  }

  // yearly
  const startDt = new Date(dt.getFullYear(), 0, 1);
  const endDt = new Date(dt.getFullYear(), 11, 31);
  return {
    start: toISO(startDt),
    end: toISO(endDt),
    label: `Year ${dt.getFullYear()}`,
  };
}

export function isDateInRange(dateStr: string, start: string, end: string): boolean {
  return dateStr >= start && dateStr <= end;
}

export function getCustomerFolderKey(
  customer: Customer,
  validCategoryIds: Set<string>
): string {
  const cid = customer.categoryId || '';
  return cid && validCategoryIds.has(cid) ? cid : UNCATEGORIZED_FOLDER_ID;
}

export function computeCategorySummaries(
  categories: Category[],
  customers: Customer[],
  transactions: WalletTransaction[],
  orders: Order[],
  allTimeTransactions?: WalletTransaction[],
  allTimeOrders?: Order[]
): CategorySummary[] {
  const validIds = new Set(categories.map((c) => c.id));
  const grouped = new Map<string, Customer[]>();
  for (const cat of categories) {
    grouped.set(cat.id, []);
  }
  const uncategorized: Customer[] = [];

  for (const cust of customers) {
    const key = getCustomerFolderKey(cust, validIds);
    if (key === UNCATEGORIZED_FOLDER_ID) {
      uncategorized.push(cust);
    } else {
      grouped.get(key)!.push(cust);
    }
  }

  const buildSummary = (
    id: string,
    name: string,
    color: string,
    isUncategorized: boolean,
    folderCustomers: Customer[],
    description?: string
  ): CategorySummary => {
    const custIds = new Set(folderCustomers.map((c) => c.id));
    let totalMoneyReceived = 0;
    for (const tx of transactions) {
      if (custIds.has(tx.customerId) && tx.type === WalletTransactionType.DEPOSIT) {
        totalMoneyReceived += tx.amount;
      }
    }

    let activeOrders = 0;
    let pendingOrders = 0;
    let completedOrders = 0;
    let totalCustomerCharges = 0;
    let totalActualPurchaseCosts = 0;

    for (const order of orders) {
      if (!custIds.has(order.customerId) || order.status === OrderStatus.CANCELLED) continue;
      activeOrders += 1;
      totalCustomerCharges += order.totalCustomerCharge;
      totalActualPurchaseCosts += order.totalPurchaseCost;
      if (order.status === OrderStatus.PENDING || order.status === OrderStatus.PROCESSING) {
        pendingOrders += 1;
      }
      if (order.status === OrderStatus.DELIVERED) {
        completedOrders += 1;
      }
    }

    const balTx = allTimeTransactions ?? transactions;
    const balOrd = allTimeOrders ?? orders;
    let availableBalances = 0;
    let outstandingDebts = 0;
    for (const cust of folderCustomers) {
      const a = computeCustomerAnalytics(cust, balTx, balOrd);
      if (a.walletBalance > 0) availableBalances += a.walletBalance;
      if (a.walletBalance < 0) outstandingDebts += Math.abs(a.walletBalance);
    }

    totalMoneyReceived = roundMoney(totalMoneyReceived);
    totalCustomerCharges = roundMoney(totalCustomerCharges);
    totalActualPurchaseCosts = roundMoney(totalActualPurchaseCosts);
    availableBalances = roundMoney(availableBalances);
    outstandingDebts = roundMoney(outstandingDebts);

    return {
      id,
      name,
      description,
      color,
      isUncategorized,
      customerCount: folderCustomers.length,
      activeOrders,
      pendingOrders,
      completedOrders,
      totalMoneyReceived,
      totalCustomerCharges,
      totalActualPurchaseCosts,
      totalGrossProfit: roundMoney(totalCustomerCharges - totalActualPurchaseCosts),
      availableBalances,
      outstandingDebts,
      netWalletPosition: roundMoney(availableBalances - outstandingDebts),
    };
  };

  const result: CategorySummary[] = categories.map((cat) =>
    buildSummary(cat.id, cat.name, cat.color, false, grouped.get(cat.id) || [], cat.description)
  );

  if (uncategorized.length > 0) {
    result.push(
      buildSummary(
        UNCATEGORIZED_FOLDER_ID,
        'Uncategorized',
        '#64748B',
        true,
        uncategorized,
        'Customers not yet placed into a folder'
      )
    );
  }

  return result;
}
