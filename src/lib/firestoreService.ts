import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  where,
  writeBatch,
  type WriteBatch,
} from 'firebase/firestore';
import {
  ExpenseCategory,
  OrderStatus,
  WalletTransactionType,
  type AuditEntityType,
  type BusinessSettings,
  type Category,
  type Customer,
  type Expense,
  type Order,
  type TrackingEvent,
  type WalletTransaction,
} from '../types/models';
import { db, handleFirestoreError, OperationType } from './firebase';
import { computeOrderFinancials, roundMoney } from './finance';
import {
  clampStr,
  cleanCode,
  ensureValidDate,
  generateDocId,
  LIMITS,
  sanitizeHttpUrl,
  sanitizeImageUrl,
  todayISO,
} from './validation';

export const DEFAULT_LOGO_PATH = '/src/assets/images/chooby_logo_mark_1797699131436.jpg';

export function getDefaultSettings(ownerId: string, email?: string | null): BusinessSettings {
  return {
    ownerId,
    businessName: 'Chooby la prospera',
    tagline: 'Personal Shopping & Concierge Order Atelier',
    logoUrl: DEFAULT_LOGO_PATH,
    email: email || '',
    phone: '',
    address: '',
    website: '',
    currencyCode: 'NGN',
    currencySymbol: '₦',
    primaryColor: '#0E4B3A',
    accentColor: '#A68A4F',
    invoiceFooter: 'Thank you for trusting Chooby la prospera with your personal shopping.',
    receiptFooter: 'Payment received and credited to your personal shopping wallet ledger.',
  };
}

function appendAudit(
  batch: WriteBatch,
  ownerId: string,
  actorEmail: string,
  action: string,
  entityType: AuditEntityType,
  entityId: string,
  summary: string
) {
  const logId = generateDocId('log');
  batch.set(doc(db, 'auditLogs', logId), {
    ownerId,
    actorEmail: clampStr(actorEmail, LIMITS.email) || 'owner',
    action: clampStr(action, 60),
    entityType,
    entityId: clampStr(entityId, 128),
    summary: clampStr(summary, LIMITS.summary),
    createdAt: serverTimestamp(),
  });
}

// ------------------------------------------------------------------
// Branding Settings
// ------------------------------------------------------------------
export async function saveBusinessSettings(
  ownerId: string,
  actorEmail: string,
  input: Omit<BusinessSettings, 'ownerId' | 'updatedAt'>,
  isExisting: boolean
): Promise<void> {
  const payload = {
    ownerId,
    businessName: clampStr(input.businessName, LIMITS.businessName) || 'Chooby la prospera',
    tagline: clampStr(input.tagline, LIMITS.tagline),
    logoUrl: sanitizeImageUrl(input.logoUrl),
    email: clampStr(input.email, LIMITS.email),
    phone: clampStr(input.phone, LIMITS.phone),
    address: clampStr(input.address, 300),
    website: clampStr(input.website, LIMITS.website),
    currencyCode: clampStr(input.currencyCode.toUpperCase(), 3) || 'NGN',
    currencySymbol: clampStr(input.currencySymbol, 6) || '₦',
    primaryColor: /^#[0-9a-fA-F]{6}$/.test(input.primaryColor) ? input.primaryColor : '#0E4B3A',
    accentColor: /^#[0-9a-fA-F]{6}$/.test(input.accentColor) ? input.accentColor : '#A68A4F',
    invoiceFooter: clampStr(input.invoiceFooter, LIMITS.footer),
    receiptFooter: clampStr(input.receiptFooter, LIMITS.footer),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    const ref = doc(db, 'settings', ownerId);
    if (isExisting) {
      const { ownerId: _omit, ...updateFields } = payload;
      void _omit;
      batch.update(ref, updateFields);
    } else {
      batch.set(ref, payload);
    }
    appendAudit(
      batch,
      ownerId,
      actorEmail,
      isExisting ? 'UPDATE_BRANDING' : 'INIT_BRANDING',
      'settings',
      ownerId,
      `Saved business branding for ${payload.businessName} (${payload.currencyCode})`
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, isExisting ? OperationType.UPDATE : OperationType.CREATE, `settings/${ownerId}`);
  }
}

// ------------------------------------------------------------------
// Categories / Folders
// ------------------------------------------------------------------
export interface CategoryInput {
  name: string;
  description: string;
  color: string;
}

export async function createCategory(
  ownerId: string,
  actorEmail: string,
  input: CategoryInput
): Promise<string> {
  const id = generateDocId('cat');
  const name = clampStr(input.name, LIMITS.categoryName);
  if (!name) throw new Error('Folder name is required.');
  const color = /^#[0-9a-fA-F]{6}$/.test(input.color) ? input.color : '#0E4B3A';

  const payload = {
    ownerId,
    name,
    description: clampStr(input.description, LIMITS.categoryDescription),
    color,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'categories', id), payload);
    appendAudit(
      batch,
      ownerId,
      actorEmail,
      'CREATE_CATEGORY',
      'category',
      id,
      `Created folder "${name}"`
    );
    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `categories/${id}`);
  }
}

export async function updateCategory(
  ownerId: string,
  actorEmail: string,
  categoryId: string,
  input: CategoryInput
): Promise<void> {
  const name = clampStr(input.name, LIMITS.categoryName);
  if (!name) throw new Error('Folder name is required.');
  const color = /^#[0-9a-fA-F]{6}$/.test(input.color) ? input.color : '#0E4B3A';

  const payload = {
    name,
    description: clampStr(input.description, LIMITS.categoryDescription),
    color,
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'categories', categoryId), payload);
    appendAudit(
      batch,
      ownerId,
      actorEmail,
      'UPDATE_CATEGORY',
      'category',
      categoryId,
      `Updated folder "${name}"`
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `categories/${categoryId}`);
  }
}

export async function deleteCategory(
  ownerId: string,
  actorEmail: string,
  category: Category,
  assignedCustomers: Customer[]
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'categories', category.id));
    // Unassign customers cleanly so no customer, wallet, or order records are lost
    for (const c of assignedCustomers.slice(0, 400)) {
      batch.update(doc(db, 'customers', c.id), {
        categoryId: '',
        updatedAt: serverTimestamp(),
      });
    }
    appendAudit(
      batch,
      ownerId,
      actorEmail,
      'DELETE_CATEGORY',
      'category',
      category.id,
      `Deleted folder "${category.name}" (${assignedCustomers.length} customer(s) moved to Uncategorized)`
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `categories/${category.id}`);
  }
}

// ------------------------------------------------------------------
// Customers
// ------------------------------------------------------------------
export interface CustomerInput {
  categoryId?: string;
  customerCode: string;
  fullName: string;
  phone: string;
  address: string;
  profileImageUrl: string;
  registrationDate: string;
  notes: string;
}

export async function createCustomer(
  ownerId: string,
  actorEmail: string,
  input: CustomerInput
): Promise<string> {
  const id = generateDocId('cust');
  const fullName = clampStr(input.fullName, LIMITS.fullName);
  if (!fullName) throw new Error('Customer full name is required.');
  const customerCode = cleanCode(input.customerCode, `CLP-${id.slice(-4).toUpperCase()}`);
  const categoryId = clampStr(input.categoryId, 128).replace(/[^a-zA-Z0-9_-]/g, '');

  const payload = {
    ownerId,
    categoryId,
    customerCode,
    fullName,
    phone: clampStr(input.phone, LIMITS.phone),
    address: clampStr(input.address, LIMITS.address),
    profileImageUrl: sanitizeImageUrl(input.profileImageUrl),
    registrationDate: ensureValidDate(input.registrationDate),
    notes: clampStr(input.notes, LIMITS.notes),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'customers', id), payload);
    appendAudit(
      batch,
      ownerId,
      actorEmail,
      'CREATE_CUSTOMER',
      'customer',
      id,
      `Registered customer ${fullName} (${customerCode})`
    );
    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `customers/${id}`);
  }
}

export async function updateCustomer(
  ownerId: string,
  actorEmail: string,
  customerId: string,
  input: CustomerInput
): Promise<void> {
  const fullName = clampStr(input.fullName, LIMITS.fullName);
  if (!fullName) throw new Error('Customer full name is required.');
  const customerCode = cleanCode(input.customerCode, `CLP-${customerId.slice(-4).toUpperCase()}`);
  const categoryId = clampStr(input.categoryId, 128).replace(/[^a-zA-Z0-9_-]/g, '');

  const payload = {
    categoryId,
    customerCode,
    fullName,
    phone: clampStr(input.phone, LIMITS.phone),
    address: clampStr(input.address, LIMITS.address),
    profileImageUrl: sanitizeImageUrl(input.profileImageUrl),
    registrationDate: ensureValidDate(input.registrationDate),
    notes: clampStr(input.notes, LIMITS.notes),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'customers', customerId), payload);
    appendAudit(
      batch,
      ownerId,
      actorEmail,
      'UPDATE_CUSTOMER',
      'customer',
      customerId,
      `Updated customer profile for ${fullName} (${customerCode})`
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `customers/${customerId}`);
  }
}

export async function deleteCustomer(
  ownerId: string,
  actorEmail: string,
  customer: Customer
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'customers', customer.id));
    appendAudit(
      batch,
      ownerId,
      actorEmail,
      'DELETE_CUSTOMER',
      'customer',
      customer.id,
      `Deleted customer ${customer.fullName} (${customer.customerCode})`
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `customers/${customer.id}`);
  }
}

// ------------------------------------------------------------------
// Wallet Transactions
// ------------------------------------------------------------------
export interface WalletTransactionInput {
  customerId: string;
  customerName: string;
  type: WalletTransactionType;
  amount: number;
  paymentMethod: string;
  reference: string;
  date: string;
  notes: string;
}

export async function createWalletTransaction(
  ownerId: string,
  actorEmail: string,
  input: WalletTransactionInput
): Promise<string> {
  const id = generateDocId('tx');
  const amount = roundMoney(Number(input.amount));
  if (!Number.isFinite(amount)) throw new Error('Enter a valid amount.');
  if (
    (input.type === WalletTransactionType.DEPOSIT || input.type === WalletTransactionType.REFUND) &&
    amount <= 0
  ) {
    throw new Error('Amount must be greater than zero.');
  }
  if (input.type === WalletTransactionType.ADJUSTMENT && amount === 0) {
    throw new Error('Adjustment amount cannot be zero.');
  }

  const payload = {
    ownerId,
    customerId: input.customerId,
    customerName: clampStr(input.customerName, LIMITS.fullName),
    type: input.type,
    amount,
    paymentMethod: clampStr(input.paymentMethod, LIMITS.paymentMethod) || 'Bank Transfer',
    reference: clampStr(input.reference, LIMITS.reference),
    date: ensureValidDate(input.date),
    notes: clampStr(input.notes, LIMITS.shortNotes),
    createdAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'walletTransactions', id), payload);
    const label =
      input.type === WalletTransactionType.DEPOSIT
        ? 'payment'
        : input.type === WalletTransactionType.REFUND
          ? 'refund'
          : 'adjustment';
    appendAudit(
      batch,
      ownerId,
      actorEmail,
      'RECORD_WALLET_TX',
      'wallet',
      id,
      `Recorded ${label} of ${amount.toFixed(2)} for ${payload.customerName} via ${payload.paymentMethod}`
    );
    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `walletTransactions/${id}`);
  }
}

export async function deleteWalletTransaction(
  ownerId: string,
  actorEmail: string,
  tx: WalletTransaction
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'walletTransactions', tx.id));
    appendAudit(
      batch,
      ownerId,
      actorEmail,
      'DELETE_WALLET_TX',
      'wallet',
      tx.id,
      `Removed ${tx.type} of ${tx.amount.toFixed(2)} for ${tx.customerName}`
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `walletTransactions/${tx.id}`);
  }
}

// ------------------------------------------------------------------
// Orders & Tracking
// ------------------------------------------------------------------
export interface OrderInput {
  orderNumber: string;
  customerId: string;
  customerName: string;
  productName: string;
  productImageUrl: string;
  quantity: number;
  unitPurchaseCost: number;
  unitSellingPrice: number;
  shoppingDate: string;
  status: OrderStatus;
  trackingCarrier: string;
  trackingNumber: string;
  trackingUrl: string;
  estimatedDelivery: string;
  notes: string;
}

export async function createOrder(
  ownerId: string,
  actorEmail: string,
  input: OrderInput
): Promise<string> {
  const id = generateDocId('ord');
  const productName = clampStr(input.productName, LIMITS.productName);
  if (!productName) throw new Error('Product name is required.');
  if (!input.customerId) throw new Error('Select a customer for this order.');

  const calc = computeOrderFinancials(input.quantity, input.unitPurchaseCost, input.unitSellingPrice);
  if (calc.quantity <= 0) throw new Error('Quantity must be greater than zero.');

  const orderNumber = cleanCode(input.orderNumber, `CLP-${Date.now().toString().slice(-5)}`);
  const customerName = clampStr(input.customerName, LIMITS.fullName);

  const payload = {
    ownerId,
    orderNumber,
    customerId: input.customerId,
    customerName,
    productName,
    productImageUrl: sanitizeImageUrl(input.productImageUrl),
    quantity: calc.quantity,
    unitPurchaseCost: calc.unitPurchaseCost,
    unitSellingPrice: calc.unitSellingPrice,
    totalPurchaseCost: calc.totalPurchaseCost,
    totalCustomerCharge: calc.totalCustomerCharge,
    profitPerProduct: calc.profitPerProduct,
    totalProfit: calc.totalProfit,
    shoppingDate: ensureValidDate(input.shoppingDate),
    status: input.status,
    trackingCarrier: clampStr(input.trackingCarrier, LIMITS.trackingCarrier),
    trackingNumber: clampStr(input.trackingNumber, LIMITS.trackingNumber),
    trackingUrl: sanitizeHttpUrl(input.trackingUrl),
    estimatedDelivery: clampStr(input.estimatedDelivery, 20),
    notes: clampStr(input.notes, LIMITS.notes),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const eventId = generateDocId('evt');

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'orders', id), payload);
    batch.set(doc(db, 'orders', id, 'trackingEvents', eventId), {
      ownerId,
      orderId: id,
      status: input.status,
      note: `Order created (${input.status}) — ${productName} × ${calc.quantity}`,
      location: '',
      createdAt: serverTimestamp(),
    });
    appendAudit(
      batch,
      ownerId,
      actorEmail,
      'CREATE_ORDER',
      'order',
      id,
      `Created order ${orderNumber} for ${customerName}: ${productName} × ${calc.quantity} (charge ${calc.totalCustomerCharge.toFixed(2)}, profit ${calc.totalProfit.toFixed(2)})`
    );
    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `orders/${id}`);
  }
}

export async function updateOrder(
  ownerId: string,
  actorEmail: string,
  order: Order,
  input: OrderInput
): Promise<void> {
  const productName = clampStr(input.productName, LIMITS.productName);
  if (!productName) throw new Error('Product name is required.');
  const calc = computeOrderFinancials(input.quantity, input.unitPurchaseCost, input.unitSellingPrice);
  if (calc.quantity <= 0) throw new Error('Quantity must be greater than zero.');

  const orderNumber = cleanCode(input.orderNumber, order.orderNumber);
  const customerName = clampStr(input.customerName, LIMITS.fullName);

  const payload = {
    orderNumber,
    customerId: input.customerId,
    customerName,
    productName,
    productImageUrl: sanitizeImageUrl(input.productImageUrl),
    quantity: calc.quantity,
    unitPurchaseCost: calc.unitPurchaseCost,
    unitSellingPrice: calc.unitSellingPrice,
    totalPurchaseCost: calc.totalPurchaseCost,
    totalCustomerCharge: calc.totalCustomerCharge,
    profitPerProduct: calc.profitPerProduct,
    totalProfit: calc.totalProfit,
    shoppingDate: ensureValidDate(input.shoppingDate),
    status: input.status,
    trackingCarrier: clampStr(input.trackingCarrier, LIMITS.trackingCarrier),
    trackingNumber: clampStr(input.trackingNumber, LIMITS.trackingNumber),
    trackingUrl: sanitizeHttpUrl(input.trackingUrl),
    estimatedDelivery: clampStr(input.estimatedDelivery, 20),
    notes: clampStr(input.notes, LIMITS.notes),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'orders', order.id), payload);
    if (order.status !== input.status) {
      const eventId = generateDocId('evt');
      batch.set(doc(db, 'orders', order.id, 'trackingEvents', eventId), {
        ownerId,
        orderId: order.id,
        status: input.status,
        note: `Status updated from ${order.status} to ${input.status}`,
        location: '',
        createdAt: serverTimestamp(),
      });
    }
    appendAudit(
      batch,
      ownerId,
      actorEmail,
      'UPDATE_ORDER',
      'order',
      order.id,
      `Updated order ${orderNumber} (${productName}) — status ${input.status}, charge ${calc.totalCustomerCharge.toFixed(2)}`
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
  }
}

export async function addTrackingUpdate(
  ownerId: string,
  actorEmail: string,
  order: Order,
  update: {
    status: OrderStatus;
    trackingCarrier: string;
    trackingNumber: string;
    trackingUrl: string;
    estimatedDelivery: string;
    note: string;
    location: string;
  }
): Promise<void> {
  const note = clampStr(update.note, LIMITS.trackingNote) || `Status set to ${update.status}`;
  const eventId = generateDocId('evt');

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'orders', order.id), {
      status: update.status,
      trackingCarrier: clampStr(update.trackingCarrier, LIMITS.trackingCarrier),
      trackingNumber: clampStr(update.trackingNumber, LIMITS.trackingNumber),
      trackingUrl: sanitizeHttpUrl(update.trackingUrl),
      estimatedDelivery: clampStr(update.estimatedDelivery, 20),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'orders', order.id, 'trackingEvents', eventId), {
      ownerId,
      orderId: order.id,
      status: update.status,
      note,
      location: clampStr(update.location, LIMITS.location),
      createdAt: serverTimestamp(),
    });
    appendAudit(
      batch,
      ownerId,
      actorEmail,
      'UPDATE_TRACKING',
      'tracking',
      order.id,
      `Tracking update on ${order.orderNumber}: ${update.status}${update.trackingNumber ? ` (#${update.trackingNumber})` : ''}`
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}/trackingEvents/${eventId}`);
  }
}

export async function fetchTrackingEvents(
  ownerId: string,
  orderId: string
): Promise<TrackingEvent[]> {
  const path = `orders/${orderId}/trackingEvents`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', ownerId),
      limit(50)
    );
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<TrackingEvent, 'id'>),
    }));
    const toMs = (v: unknown) => {
      if (v instanceof Date) return v.getTime();
      if (v && typeof v === 'object' && 'toMillis' in v && typeof (v as { toMillis: () => number }).toMillis === 'function') {
        return (v as { toMillis: () => number }).toMillis();
      }
      return Date.now();
    };
    list.sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteOrder(
  ownerId: string,
  actorEmail: string,
  order: Order
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'orders', order.id));
    appendAudit(
      batch,
      ownerId,
      actorEmail,
      'DELETE_ORDER',
      'order',
      order.id,
      `Deleted order ${order.orderNumber} (${order.productName})`
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `orders/${order.id}`);
  }
}

// ------------------------------------------------------------------
// Operating Expenses
// ------------------------------------------------------------------
export interface ExpenseInput {
  category: ExpenseCategory;
  title: string;
  amount: number;
  date: string;
  vendor: string;
  reference: string;
  notes: string;
}

export async function createExpense(
  ownerId: string,
  actorEmail: string,
  input: ExpenseInput
): Promise<string> {
  const id = generateDocId('exp');
  const title = clampStr(input.title, LIMITS.title);
  if (!title) throw new Error('Expense title is required.');
  const amount = roundMoney(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Amount must be greater than zero.');

  const payload = {
    ownerId,
    category: input.category,
    title,
    amount,
    date: ensureValidDate(input.date),
    vendor: clampStr(input.vendor, LIMITS.vendor),
    reference: clampStr(input.reference, LIMITS.reference),
    notes: clampStr(input.notes, LIMITS.shortNotes),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'expenses', id), payload);
    appendAudit(
      batch,
      ownerId,
      actorEmail,
      'CREATE_EXPENSE',
      'expense',
      id,
      `Recorded ${input.category} expense: ${title} (${amount.toFixed(2)})`
    );
    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `expenses/${id}`);
  }
}

export async function updateExpense(
  ownerId: string,
  actorEmail: string,
  expenseId: string,
  input: ExpenseInput
): Promise<void> {
  const title = clampStr(input.title, LIMITS.title);
  if (!title) throw new Error('Expense title is required.');
  const amount = roundMoney(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Amount must be greater than zero.');

  const payload = {
    category: input.category,
    title,
    amount,
    date: ensureValidDate(input.date),
    vendor: clampStr(input.vendor, LIMITS.vendor),
    reference: clampStr(input.reference, LIMITS.reference),
    notes: clampStr(input.notes, LIMITS.shortNotes),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'expenses', expenseId), payload);
    appendAudit(
      batch,
      ownerId,
      actorEmail,
      'UPDATE_EXPENSE',
      'expense',
      expenseId,
      `Updated ${input.category} expense: ${title} (${amount.toFixed(2)})`
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `expenses/${expenseId}`);
  }
}

export async function deleteExpense(
  ownerId: string,
  actorEmail: string,
  expense: Expense
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'expenses', expense.id));
    appendAudit(
      batch,
      ownerId,
      actorEmail,
      'DELETE_EXPENSE',
      'expense',
      expense.id,
      `Deleted ${expense.category} expense: ${expense.title}`
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `expenses/${expense.id}`);
  }
}

// ------------------------------------------------------------------
// Optional Explicit One-Click Sample Data Seeder (<= 10 docs)
// ------------------------------------------------------------------
export async function seedSampleData(ownerId: string, actorEmail: string): Promise<void> {
  const today = todayISO();
  const c1 = 'cust_sample_amara';
  const c2 = 'cust_sample_david';
  const c3 = 'cust_sample_nadia';

  // Firestore rules check ownsCustomer() via get() on create, so commit customers FIRST!
  const batchCustomers = writeBatch(db);
  batchCustomers.set(doc(db, 'customers', c1), {
    ownerId,
    customerCode: 'CLP-C001',
    fullName: 'Amara Okafor',
    phone: '+234 803 555 0142',
    address: '14 Admiralty Way, Lekki Phase 1',
    profileImageUrl: '',
    registrationDate: today,
    notes: 'Prefers neutral leather goods and express courier delivery.',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batchCustomers.set(doc(db, 'customers', c2), {
    ownerId,
    customerCode: 'CLP-C002',
    fullName: 'David Mensah',
    phone: '+1 404 555 0198',
    address: '822 Peachtree St NE, Atlanta, GA',
    profileImageUrl: '',
    registrationDate: today,
    notes: 'Watches and classic menswear client.',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batchCustomers.set(doc(db, 'customers', c3), {
    ownerId,
    customerCode: 'CLP-C003',
    fullName: 'Nadia Benali',
    phone: '+44 20 7946 0183',
    address: '29 Kensington High St, London',
    profileImageUrl: '',
    registrationDate: today,
    notes: 'Fine fragrances & seasonal gift sourcing.',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    await batchCustomers.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'customers');
  }

  const batchRecords = writeBatch(db);
  // 2 deposits (one leaves Amara with credit, one leaves David owing balance for realistic debt demo)
  batchRecords.set(doc(db, 'walletTransactions', 'tx_sample_1'), {
    ownerId,
    customerId: c1,
    customerName: 'Amara Okafor',
    type: WalletTransactionType.DEPOSIT,
    amount: 250000,
    paymentMethod: 'Bank Transfer',
    reference: 'TRF-2026-0084',
    date: today,
    notes: 'Retainer deposit for handbag sourcing.',
    createdAt: serverTimestamp(),
  });
  batchRecords.set(doc(db, 'walletTransactions', 'tx_sample_2'), {
    ownerId,
    customerId: c2,
    customerName: 'David Mensah',
    type: WalletTransactionType.DEPOSIT,
    amount: 95000,
    paymentMethod: 'Bank Transfer',
    reference: 'TRF-2026-0092',
    date: today,
    notes: 'Initial deposit toward dress watch order.',
    createdAt: serverTimestamp(),
  });

  // 3 orders with our generated studio product photos
  const o1Calc = computeOrderFinancials(1, 115000, 155000);
  batchRecords.set(doc(db, 'orders', 'ord_sample_1'), {
    ownerId,
    orderNumber: 'CLP-1001',
    customerId: c1,
    customerName: 'Amara Okafor',
    productName: 'Structured Cognac Leather Tote',
    productImageUrl: '/src/assets/images/sample_handbag_1797699133525.jpg',
    ...o1Calc,
    shoppingDate: today,
    status: OrderStatus.DELIVERED,
    trackingCarrier: 'DHL Express',
    trackingNumber: 'DHL89420155',
    trackingUrl: '',
    estimatedDelivery: today,
    notes: 'Inspected clasp and dust bag before dispatch.',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const o2Calc = computeOrderFinancials(1, 98000, 130000);
  batchRecords.set(doc(db, 'orders', 'ord_sample_2'), {
    ownerId,
    orderNumber: 'CLP-1002',
    customerId: c2,
    customerName: 'David Mensah',
    productName: 'Minimalist Ivory Dial Dress Watch',
    productImageUrl: '/src/assets/images/sample_watch_1797699131412.jpg',
    ...o2Calc,
    shoppingDate: today,
    status: OrderStatus.SHIPPED,
    trackingCarrier: 'FedEx Priority',
    trackingNumber: 'FDX44019283',
    trackingUrl: '',
    estimatedDelivery: today,
    notes: 'Remaining balance of 35,000.00 due upon receipt.',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const o3Calc = computeOrderFinancials(2, 24000, 35000);
  batchRecords.set(doc(db, 'orders', 'ord_sample_3'), {
    ownerId,
    orderNumber: 'CLP-1003',
    customerId: c3,
    customerName: 'Nadia Benali',
    productName: 'Artisanal Amber Eau de Parfum (100ml)',
    productImageUrl: '/src/assets/images/sample_perfume_1797699132419.jpg',
    ...o3Calc,
    shoppingDate: today,
    status: OrderStatus.PROCESSING,
    trackingCarrier: '',
    trackingNumber: '',
    trackingUrl: '',
    estimatedDelivery: '',
    notes: 'Sourcing directly from boutique distributor.',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // 2 operating expenses
  batchRecords.set(doc(db, 'expenses', 'exp_sample_1'), {
    ownerId,
    category: ExpenseCategory.PACKAGING,
    title: 'Branded Emerald Gift Boxes & Ribbon',
    amount: 12500,
    date: today,
    vendor: 'Maison Pack Co.',
    reference: 'INV-PK-309',
    notes: 'Restock of rigid boxes and satin ribbon.',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batchRecords.set(doc(db, 'expenses', 'exp_sample_2'), {
    ownerId,
    category: ExpenseCategory.DELIVERY,
    title: 'Local Courier Pickup & Drop-off',
    amount: 8500,
    date: today,
    vendor: 'Swift Dispatch',
    reference: 'SD-7741',
    notes: 'Boutique pickup and customer dispatch run.',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  appendAudit(
    batchRecords,
    ownerId,
    actorEmail,
    'SEED_SAMPLE_DATA',
    'system',
    'sample',
    'Loaded sample customers, orders, payments, and expenses'
  );

  try {
    await batchRecords.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'sample_data');
  }
}
