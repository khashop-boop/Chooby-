import type { Timestamp } from 'firebase/firestore';

export enum OrderStatus {
  PENDING = 'Pending',
  PROCESSING = 'Processing',
  PURCHASED = 'Purchased',
  SHIPPED = 'Shipped',
  DELIVERED = 'Delivered',
  CANCELLED = 'Cancelled',
}

export const ORDER_STATUS_LIST: OrderStatus[] = [
  OrderStatus.PENDING,
  OrderStatus.PROCESSING,
  OrderStatus.PURCHASED,
  OrderStatus.SHIPPED,
  OrderStatus.DELIVERED,
  OrderStatus.CANCELLED,
];

export enum ExpenseCategory {
  TRANSPORTATION = 'Transportation',
  DELIVERY = 'Delivery',
  PACKAGING = 'Packaging',
  INTERNET = 'Internet',
  OTHER = 'Other',
}

export const EXPENSE_CATEGORY_LIST: ExpenseCategory[] = [
  ExpenseCategory.TRANSPORTATION,
  ExpenseCategory.DELIVERY,
  ExpenseCategory.PACKAGING,
  ExpenseCategory.INTERNET,
  ExpenseCategory.OTHER,
];

export enum WalletTransactionType {
  DEPOSIT = 'deposit',
  REFUND = 'refund',
  ADJUSTMENT = 'adjustment',
}

export const PAYMENT_METHODS: string[] = [
  'Bank Transfer',
  'Cash',
  'Debit / Credit Card',
  'Mobile Money',
  'Zelle / Wire',
  'Other',
];

export type CurrencyOption = {
  code: string;
  symbol: string;
  label: string;
};

export const CURRENCY_OPTIONS: CurrencyOption[] = [
  { code: 'NGN', symbol: '₦', label: 'Nigerian Naira (NGN)' },
  { code: 'USD', symbol: '$', label: 'US Dollar (USD)' },
  { code: 'EUR', symbol: '€', label: 'Euro (EUR)' },
  { code: 'GBP', symbol: '£', label: 'British Pound (GBP)' },
  { code: 'CAD', symbol: 'CA$', label: 'Canadian Dollar (CAD)' },
  { code: 'GHS', symbol: 'GH₵', label: 'Ghanaian Cedi (GHS)' },
  { code: 'KES', symbol: 'KSh', label: 'Kenyan Shilling (KES)' },
  { code: 'ZAR', symbol: 'R', label: 'South African Rand (ZAR)' },
  { code: 'AED', symbol: 'AED ', label: 'UAE Dirham (AED)' },
];

export type NavTab =
  | 'dashboard'
  | 'customers'
  | 'wallets'
  | 'expenses'
  | 'reports'
  | 'branding'
  | 'audit';

export type ReportPeriod = 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface BusinessSettings {
  ownerId: string;
  businessName: string;
  tagline?: string;
  logoUrl?: string;
  email?: string;
  phone?: string;
  address?: string;
  website?: string;
  currencyCode: string;
  currencySymbol: string;
  primaryColor: string;
  accentColor: string;
  invoiceFooter?: string;
  receiptFooter?: string;
  updatedAt?: Timestamp | Date | null;
}

export const FOLDER_COLORS: { hex: string; label: string }[] = [
  { hex: '#0E4B3A', label: 'Pine' },
  { hex: '#A68A4F', label: 'Gold' },
  { hex: '#1D4ED8', label: 'Cobalt' },
  { hex: '#7C3AED', label: 'Plum' },
  { hex: '#B45309', label: 'Amber' },
  { hex: '#BE123C', label: 'Rose' },
  { hex: '#0F766E', label: 'Teal' },
  { hex: '#334155', label: 'Slate' },
];

export interface Category {
  id: string;
  ownerId: string;
  name: string;
  description?: string;
  color: string; // #RRGGBB
  createdAt?: Timestamp | Date | null;
  updatedAt?: Timestamp | Date | null;
}

export interface Customer {
  id: string;
  ownerId: string;
  categoryId?: string;
  customerCode: string;
  fullName: string;
  phone?: string;
  address?: string;
  profileImageUrl?: string;
  registrationDate: string; // YYYY-MM-DD
  notes?: string;
  createdAt?: Timestamp | Date | null;
  updatedAt?: Timestamp | Date | null;
}

export interface WalletTransaction {
  id: string;
  ownerId: string;
  customerId: string;
  customerName: string;
  type: WalletTransactionType;
  amount: number; // Positive for deposit/refund; signed non-zero for adjustment
  paymentMethod: string;
  reference?: string;
  date: string; // YYYY-MM-DD
  notes?: string;
  createdAt?: Timestamp | Date | null;
}

export interface Order {
  id: string;
  ownerId: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  productName: string;
  productImageUrl?: string;
  quantity: number;
  unitPurchaseCost: number;
  unitSellingPrice: number;
  totalPurchaseCost: number;
  totalCustomerCharge: number;
  profitPerProduct: number;
  totalProfit: number;
  shoppingDate: string; // YYYY-MM-DD
  status: OrderStatus;
  trackingCarrier?: string;
  trackingNumber?: string;
  trackingUrl?: string;
  estimatedDelivery?: string;
  notes?: string;
  createdAt?: Timestamp | Date | null;
  updatedAt?: Timestamp | Date | null;
}

export interface TrackingEvent {
  id: string;
  ownerId: string;
  orderId: string;
  status: OrderStatus;
  note: string;
  location?: string;
  createdAt?: Timestamp | Date | null;
}

export interface Expense {
  id: string;
  ownerId: string;
  category: ExpenseCategory;
  title: string;
  amount: number;
  date: string; // YYYY-MM-DD
  vendor?: string;
  reference?: string;
  notes?: string;
  createdAt?: Timestamp | Date | null;
  updatedAt?: Timestamp | Date | null;
}

export type AuditEntityType =
  | 'category'
  | 'customer'
  | 'wallet'
  | 'order'
  | 'tracking'
  | 'expense'
  | 'settings'
  | 'system';

export interface AuditLog {
  id: string;
  ownerId: string;
  actorEmail: string;
  action: string;
  entityType: AuditEntityType;
  entityId: string;
  summary: string;
  createdAt?: Timestamp | Date | null;
}

export interface CustomerAnalytics {
  customer: Customer;
  totalPayments: number; // Deposits only
  totalRefundsAndAdjustments: number; // Refunds + adjustments
  totalOrders: number; // Active (non-cancelled) orders
  cancelledOrders: number;
  totalMoneySpent: number; // Active customer charges (selling price)
  totalPurchaseCosts: number; // Active actual purchase costs
  totalProfitEarned: number; // Active gross profit from customer
  walletBalance: number; // Can be negative (debt) or positive (credit)
  outstandingDebt: number; // Positive magnitude when walletBalance < 0, else 0
  availableCredit: number; // Positive magnitude when walletBalance > 0, else 0
}

export interface DashboardSummary {
  totalCustomers: number;
  totalMoneyReceived: number;
  totalCustomerCharges: number;
  totalActualPurchaseCosts: number;
  totalGrossProfit: number;
  totalOperatingExpenses: number;
  netProfit: number;
  outstandingCustomerDebts: number;
  availableCustomerBalances: number;
  pendingOrders: number;
  completedOrders: number;
  activeOrdersCount: number;
  cancelledOrdersCount: number;
}

export interface StatementEntry {
  id: string;
  date: string;
  sortTime: number;
  entryType: 'deposit' | 'refund' | 'adjustment' | 'order';
  reference: string;
  description: string;
  credit: number; // Increases customer wallet
  debit: number; // Deducts from customer wallet (order selling price or negative adjustment)
  runningBalance: number;
  status?: OrderStatus;
}

export interface CategorySummary {
  id: string; // category.id or '__uncategorized__'
  name: string;
  description?: string;
  color: string;
  isUncategorized: boolean;
  customerCount: number;
  activeOrders: number;
  pendingOrders: number;
  completedOrders: number;
  totalMoneyReceived: number;
  totalCustomerCharges: number;
  totalActualPurchaseCosts: number;
  totalGrossProfit: number;
  availableBalances: number;
  outstandingDebts: number;
  netWalletPosition: number;
}
