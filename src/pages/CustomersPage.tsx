import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Pencil,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  Truck,
  Upload,
  Wallet,
} from 'lucide-react';
import type { BrandedDocument } from '../components/DocumentModal';
import { FolderModal } from '../components/FolderModal';
import { Modal } from '../components/Modal';
import {
  ORDER_STATUS_STYLE,
  OrderFormModal,
  OrderTrackingDrawer,
} from '../components/OrderModals';
import { SafeImage } from '../components/SafeImage';
import {
  buildCustomerStatement,
  computeCategorySummaries,
  computeCustomerAnalytics,
  formatCompactMoney,
  formatDateDisplay,
  formatMoney,
  getCustomerFolderKey,
  UNCATEGORIZED_FOLDER_ID,
} from '../lib/finance';
import {
  createCustomer,
  deleteCategory,
  deleteCustomer,
  deleteOrder,
  updateCustomer,
  type CustomerInput,
} from '../lib/firestoreService';
import { compressImageToDataUrl, isValidImageInput, todayISO } from '../lib/validation';
import {
  ORDER_STATUS_LIST,
  OrderStatus,
  type BusinessSettings,
  type Category,
  type Customer,
  type Order,
  type WalletTransaction,
} from '../types/models';

interface CustomersPageProps {
  ownerId: string;
  actorEmail: string;
  settings: BusinessSettings;
  categories: Category[];
  customers: Customer[];
  transactions: WalletTransaction[];
  orders: Order[];
  initialCustomerId?: string | null;
  onInitialCustomerConsumed?: () => void;
  initialFolderId?: string | null;
  onInitialFolderConsumed?: () => void;
  onOpenDocument: (doc: BrandedDocument) => void;
  onQuickPaymentForCustomer: (customerId: string) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

type BalanceFilter = 'all' | 'credit' | 'debt' | 'settled';

function emptyForm(nextIndex: number, defaultCategoryId = ''): CustomerInput {
  return {
    categoryId: defaultCategoryId,
    customerCode: `CLP-C${String(nextIndex).padStart(3, '0')}`,
    fullName: '',
    phone: '',
    address: '',
    profileImageUrl: '',
    registrationDate: todayISO(),
    notes: '',
  };
}

export function CustomersPage({
  ownerId,
  actorEmail,
  settings,
  categories,
  customers,
  transactions,
  orders,
  initialCustomerId,
  onInitialCustomerConsumed,
  initialFolderId,
  onInitialFolderConsumed,
  onOpenDocument,
  onQuickPaymentForCustomer,
  onNotify,
}: CustomersPageProps) {
  const sym = settings.currencySymbol;
  const [activeFolderId, setActiveFolderId] = useState<string>('all');
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<Category | null>(null);
  const [confirmDeleteFolder, setConfirmDeleteFolder] = useState<Category | null>(null);

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<BalanceFilter>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [form, setForm] = useState<CustomerInput>(() => emptyForm(customers.length + 1));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Customer | null>(null);

  // Per-customer order management state
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [orderTargetCustomer, setOrderTargetCustomer] = useState<Customer | null>(null);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [trackingOrderId, setTrackingOrderId] = useState<string | null>(null);
  const [confirmDeleteOrder, setConfirmDeleteOrder] = useState<Order | null>(null);
  const [drawerOrderStatusFilter, setDrawerOrderStatusFilter] = useState<'all' | OrderStatus>('all');

  useEffect(() => {
    if (initialFolderId) {
      setActiveFolderId(initialFolderId);
      setSearch('');
      setFilter('all');
      onInitialFolderConsumed?.();
    }
  }, [initialFolderId, onInitialFolderConsumed]);

  useEffect(() => {
    if (initialCustomerId) {
      setSelectedCustomerId(initialCustomerId);
      setDrawerOrderStatusFilter('all');
      onInitialCustomerConsumed?.();
    }
  }, [initialCustomerId, onInitialCustomerConsumed]);

  const validCategoryIds = useMemo(() => new Set(categories.map((c) => c.id)), [categories]);
  const categoryById = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  // If the currently viewed folder was deleted, return to All Folders
  useEffect(() => {
    if (
      activeFolderId !== 'all' &&
      activeFolderId !== UNCATEGORIZED_FOLDER_ID &&
      !validCategoryIds.has(activeFolderId)
    ) {
      setActiveFolderId('all');
    }
  }, [activeFolderId, validCategoryIds]);

  const folderSummaries = useMemo(
    () => computeCategorySummaries(categories, customers, transactions, orders),
    [categories, customers, transactions, orders]
  );

  const activeFolderObj = useMemo(
    () =>
      activeFolderId !== 'all' && activeFolderId !== UNCATEGORIZED_FOLDER_ID
        ? categoryById.get(activeFolderId) || null
        : null,
    [activeFolderId, categoryById]
  );

  const activeFolderSummary = useMemo(
    () =>
      activeFolderId === 'all'
        ? null
        : folderSummaries.find((s) => s.id === activeFolderId) || null,
    [activeFolderId, folderSummaries]
  );

  const analyticsList = useMemo(
    () => customers.map((c) => computeCustomerAnalytics(c, transactions, orders)),
    [customers, transactions, orders]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return analyticsList.filter((item) => {
      if (activeFolderId !== 'all') {
        const key = getCustomerFolderKey(item.customer, validCategoryIds);
        if (key !== activeFolderId) return false;
      }
      if (filter === 'credit' && item.walletBalance <= 0) return false;
      if (filter === 'debt' && item.walletBalance >= 0) return false;
      if (filter === 'settled' && item.walletBalance !== 0) return false;
      if (!q) return true;
      const folderName = item.customer.categoryId
        ? (categoryById.get(item.customer.categoryId)?.name || '').toLowerCase()
        : '';
      return (
        item.customer.fullName.toLowerCase().includes(q) ||
        item.customer.customerCode.toLowerCase().includes(q) ||
        (item.customer.phone || '').toLowerCase().includes(q) ||
        folderName.includes(q)
      );
    });
  }, [analyticsList, activeFolderId, validCategoryIds, categoryById, search, filter]);

  const selectedAnalytics = useMemo(
    () => analyticsList.find((a) => a.customer.id === selectedCustomerId) || null,
    [analyticsList, selectedCustomerId]
  );

  const selectedCustomerOrders = useMemo(
    () =>
      selectedCustomerId
        ? orders.filter((o) => o.customerId === selectedCustomerId)
        : [],
    [orders, selectedCustomerId]
  );

  const filteredCustomerOrders = useMemo(() => {
    if (drawerOrderStatusFilter === 'all') return selectedCustomerOrders;
    return selectedCustomerOrders.filter((o) => o.status === drawerOrderStatusFilter);
  }, [selectedCustomerOrders, drawerOrderStatusFilter]);

  const trackingOrder = useMemo(
    () => (trackingOrderId ? orders.find((o) => o.id === trackingOrderId) || null : null),
    [orders, trackingOrderId]
  );

  const selectedStatement = useMemo(
    () =>
      selectedCustomerId
        ? buildCustomerStatement(selectedCustomerId, transactions, orders)
        : [],
    [selectedCustomerId, transactions, orders]
  );

  const openAddOrderForCustomer = (customer: Customer) => {
    setEditingOrder(null);
    setOrderTargetCustomer(customer);
    setOrderModalOpen(true);
  };

  const openEditOrder = (order: Order, customer: Customer) => {
    setEditingOrder(order);
    setOrderTargetCustomer(customer);
    setOrderModalOpen(true);
  };

  const handleDeleteOrder = async () => {
    if (!confirmDeleteOrder) return;
    try {
      await deleteOrder(ownerId, actorEmail, confirmDeleteOrder);
      if (trackingOrderId === confirmDeleteOrder.id) setTrackingOrderId(null);
      onNotify(`Deleted order ${confirmDeleteOrder.orderNumber}`);
      setConfirmDeleteOrder(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete order.', 'error');
    }
  };

  const openCreate = () => {
    setEditing(null);
    const defaultCat =
      activeFolderId !== 'all' && activeFolderId !== UNCATEGORIZED_FOLDER_ID
        ? activeFolderId
        : '';
    setForm(emptyForm(customers.length + 1, defaultCat));
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (customer: Customer) => {
    setEditing(customer);
    setForm({
      categoryId:
        customer.categoryId && validCategoryIds.has(customer.categoryId)
          ? customer.categoryId
          : '',
      customerCode: customer.customerCode,
      fullName: customer.fullName,
      phone: customer.phone || '',
      address: customer.address || '',
      profileImageUrl: customer.profileImageUrl || '',
      registrationDate: customer.registrationDate,
      notes: customer.notes || '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const openCreateFolder = () => {
    setEditingFolder(null);
    setFolderModalOpen(true);
  };

  const openEditFolder = (folder: Category) => {
    setEditingFolder(folder);
    setFolderModalOpen(true);
  };

  const handleDeleteFolder = async () => {
    if (!confirmDeleteFolder) return;
    try {
      const assigned = customers.filter((c) => c.categoryId === confirmDeleteFolder.id);
      await deleteCategory(ownerId, actorEmail, confirmDeleteFolder, assigned);
      if (activeFolderId === confirmDeleteFolder.id) setActiveFolderId('all');
      onNotify(`Deleted folder "${confirmDeleteFolder.name}"`);
      setConfirmDeleteFolder(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete folder.', 'error');
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    try {
      const dataUrl = await compressImageToDataUrl(file, 160);
      setForm((prev) => ({ ...prev, profileImageUrl: dataUrl }));
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to load image.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!form.fullName.trim()) {
      setFormError('Full name is required.');
      return;
    }
    if (!isValidImageInput(form.profileImageUrl)) {
      setFormError('Profile image must be a valid http(s) URL or uploaded photo.');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await updateCustomer(ownerId, actorEmail, editing.id, form);
        onNotify(`Updated ${form.fullName}`);
      } else {
        await createCustomer(ownerId, actorEmail, form);
        onNotify(`Registered ${form.fullName}`);
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save customer.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    try {
      await deleteCustomer(ownerId, actorEmail, confirmDelete);
      if (selectedCustomerId === confirmDelete.id) setSelectedCustomerId(null);
      onNotify(`Deleted ${confirmDelete.fullName}`);
      setConfirmDelete(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete customer.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0">
          {activeFolderId !== 'all' && (
            <button
              type="button"
              onClick={() => setActiveFolderId('all')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0E4B3A] hover:underline mb-2 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>All Folders</span>
            </button>
          )}
          <div className="flex items-center gap-3 min-w-0">
            {activeFolderId !== 'all' && (
              <span
                className="w-9 h-9 rounded-lg flex items-center justify-center text-white shrink-0"
                style={{ backgroundColor: activeFolderObj?.color || '#64748B' }}
              >
                <FolderOpen className="w-5 h-5" />
              </span>
            )}
            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#14201C] tracking-tight truncate">
              {activeFolderId === 'all'
                ? 'Customers & Folders'
                : activeFolderObj?.name || 'Uncategorized'}
            </h1>
          </div>
          <p className="text-sm text-[#52615B] mt-1">
            {activeFolderId === 'all'
              ? 'Organize clients into category folders (like Furniture, Fabrics, or Perfumes) to manage each group’s money, orders, and profit.'
              : activeFolderObj?.description ||
                (activeFolderId === UNCATEGORIZED_FOLDER_ID
                  ? 'Customers not yet assigned to a folder. Click Edit on any customer to move them into one.'
                  : 'Add customers, record payments, and manage orders inside this folder.')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {activeFolderId === 'all' ? (
            <button
              type="button"
              onClick={openCreateFolder}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#CBD3CE] bg-white text-sm font-medium text-[#14201C] hover:bg-[#F1F3F1] transition-colors whitespace-nowrap cursor-pointer"
            >
              <FolderPlus className="w-4 h-4 text-[#0E4B3A]" />
              <span>New Folder</span>
            </button>
          ) : (
            activeFolderObj && (
              <>
                <button
                  type="button"
                  onClick={() => openEditFolder(activeFolderObj)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#CBD3CE] bg-white text-xs font-medium text-[#14201C] hover:bg-[#F1F3F1] cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit Folder</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteFolder(activeFolderObj)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#CBD3CE] bg-white text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </>
            )
          )}
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0E4B3A] text-white text-sm font-medium hover:bg-[#0A382B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>
              {activeFolderObj ? `Add to ${activeFolderObj.name}` : 'Add Customer'}
            </span>
          </button>
        </div>
      </div>

      {/* Category Folders Grid (Top-level view) */}
      {activeFolderId === 'all' && (
        <div className="space-y-3">
          {folderSummaries.length === 0 ? (
            <div className="bg-white border border-dashed border-[#CBD3CE] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <Folder className="w-5 h-5 text-[#0E4B3A] mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-[#14201C]">
                    Create folders to separate your shopping niches
                  </p>
                  <p className="text-xs text-[#52615B] mt-0.5">
                    For example: <strong>Furniture</strong>, <strong>Clothing & Fabrics</strong>, or{' '}
                    <strong>Perfumes</strong> — track each folder&apos;s customers, wallet money, and profit separately.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={openCreateFolder}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0E4B3A] text-white text-xs font-medium hover:bg-[#0A382B] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>Create First Folder</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
              {folderSummaries.map((folder) => {
                const rawCat = folder.isUncategorized ? null : categoryById.get(folder.id) || null;
                return (
                  <div
                    key={folder.id}
                    onClick={() => setActiveFolderId(folder.id)}
                    className="group bg-white border border-[#E2E6E3] hover:border-[#0E4B3A] rounded-xl p-4 transition-colors cursor-pointer flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0"
                          style={{ backgroundColor: folder.color }}
                        >
                          <Folder className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-[#14201C] truncate">
                            {folder.name}
                          </h3>
                          <p className="text-[11px] text-[#52615B]">
                            {folder.customerCount} customer{folder.customerCount === 1 ? '' : 's'} ·{' '}
                            {folder.activeOrders} order{folder.activeOrders === 1 ? '' : 's'}
                          </p>
                        </div>
                      </div>
                      {rawCat && (
                        <div
                          className="inline-flex items-center gap-0.5 shrink-0 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => openEditFolder(rawCat)}
                            className="p-1 rounded text-[#52615B] hover:bg-[#F1F3F1] hover:text-[#14201C] cursor-pointer"
                            title="Edit folder"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteFolder(rawCat)}
                            className="p-1 rounded text-[#52615B] hover:bg-red-50 hover:text-red-700 cursor-pointer"
                            title="Delete folder"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-3 border-t border-[#F1F3F1] text-xs">
                      <div>
                        <p className="text-[10px] text-[#52615B]">Money Received</p>
                        <p className="font-mono-num font-semibold text-[#14201C]">
                          {formatCompactMoney(folder.totalMoneyReceived, sym)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[10px] text-[#52615B]">Profit Earned</p>
                        <p className="font-mono-num font-semibold text-[#15803D]">
                          {formatCompactMoney(folder.totalGrossProfit, sym)}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Active Folder Summary Strip */}
      {activeFolderSummary && (
        <div className="bg-white border border-[#E2E6E3] rounded-xl grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E6E3]">
          <div className="p-3.5">
            <p className="text-[11px] text-[#52615B]">Customers</p>
            <p className="font-mono-num text-base font-semibold text-[#14201C] mt-0.5">
              {activeFolderSummary.customerCount}
            </p>
          </div>
          <div className="p-3.5">
            <p className="text-[11px] text-[#52615B]">Money Received</p>
            <p className="font-mono-num text-base font-semibold text-[#14201C] mt-0.5">
              {formatMoney(activeFolderSummary.totalMoneyReceived, sym)}
            </p>
          </div>
          <div className="p-3.5">
            <p className="text-[11px] text-[#52615B]">Charges</p>
            <p className="font-mono-num text-base font-semibold text-[#14201C] mt-0.5">
              {formatMoney(activeFolderSummary.totalCustomerCharges, sym)}
            </p>
          </div>
          <div className="p-3.5">
            <p className="text-[11px] text-[#52615B]">Purchase Costs</p>
            <p className="font-mono-num text-base font-semibold text-[#52615B] mt-0.5">
              {formatMoney(activeFolderSummary.totalActualPurchaseCosts, sym)}
            </p>
          </div>
          <div className="p-3.5">
            <p className="text-[11px] text-[#52615B]">Profit Earned</p>
            <p className="font-mono-num text-base font-semibold text-[#15803D] mt-0.5">
              {formatMoney(activeFolderSummary.totalGrossProfit, sym)}
            </p>
          </div>
          <div className="p-3.5">
            <p className="text-[11px] text-[#52615B]">Available Bal.</p>
            <p className="font-mono-num text-base font-semibold text-[#0E4B3A] mt-0.5">
              {formatMoney(activeFolderSummary.availableBalances, sym)}
            </p>
          </div>
          <div className="p-3.5">
            <p className="text-[11px] text-[#52615B]">Debt Owing</p>
            <p
              className={`font-mono-num text-base font-semibold mt-0.5 ${
                activeFolderSummary.outstandingDebts > 0 ? 'text-red-700' : 'text-[#52615B]'
              }`}
            >
              {formatMoney(activeFolderSummary.outstandingDebts, sym)}
            </p>
          </div>
        </div>
      )}

      {/* Filters Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[#6B7A74] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, ID, or phone..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
          />
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-[#E9ECEA] rounded-lg self-start">
          {(
            [
              ['all', 'All'],
              ['credit', 'In Credit'],
              ['debt', 'Owing Debt'],
              ['settled', 'Settled'],
            ] as [BalanceFilter, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                filter === key
                  ? 'bg-white text-[#14201C] shadow-xs'
                  : 'text-[#52615B] hover:text-[#14201C]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Customer Ledger Table */}
      <div className="bg-white border border-[#E2E6E3] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#F7F8F7] border-b border-[#E2E6E3] text-xs font-medium text-[#52615B]">
                <th className="text-left px-5 py-3">Customer</th>
                <th className="text-right px-4 py-3">Payments</th>
                <th className="text-right px-4 py-3">Orders</th>
                <th className="text-right px-4 py-3">Charges</th>
                <th className="text-right px-4 py-3">Profit Earned</th>
                <th className="text-right px-4 py-3">Wallet Balance</th>
                <th className="text-right px-5 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E6E3]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-[#52615B]">
                    {customers.length === 0
                      ? 'No customers registered yet. Add your first customer to begin tracking wallets and orders.'
                      : 'No customers match your current filter.'}
                  </td>
                </tr>
              ) : (
                filtered.map((item) => {
                  const c = item.customer;
                  return (
                    <tr
                      key={c.id}
                      className="hover:bg-[#F7F8F7]/70 transition-colors cursor-pointer"
                      onClick={() => {
                        setSelectedCustomerId(c.id);
                        setDrawerOrderStatusFilter('all');
                      }}
                    >
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <SafeImage
                            src={c.profileImageUrl}
                            alt={c.fullName}
                            fallbackText={c.fullName}
                            mode="avatar"
                            className="w-9 h-9 rounded-full object-cover"
                          />
                          <div className="min-w-0">
                            <p className="font-medium text-[#14201C] truncate">{c.fullName}</p>
                            <p className="text-xs text-[#52615B] truncate">
                              <span className="font-mono">{c.customerCode}</span>
                              {c.phone ? ` · ${c.phone}` : ''}
                            </p>
                            {activeFolderId === 'all' && c.categoryId && categoryById.get(c.categoryId) && (
                              <p className="inline-flex items-center gap-1.5 text-[11px] text-[#52615B] mt-0.5">
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{ backgroundColor: categoryById.get(c.categoryId)!.color }}
                                />
                                <span className="truncate">{categoryById.get(c.categoryId)!.name}</span>
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num text-[#14201C] whitespace-nowrap">
                        {formatMoney(item.totalPayments, sym)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num text-[#52615B]">
                        {item.totalOrders}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num text-[#14201C] whitespace-nowrap">
                        {formatMoney(item.totalMoneySpent, sym)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num font-medium text-[#15803D] whitespace-nowrap">
                        {formatMoney(item.totalProfitEarned, sym)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <p
                          className={`font-mono-num font-semibold ${
                            item.walletBalance < 0
                              ? 'text-red-700'
                              : item.walletBalance > 0
                                ? 'text-[#0E4B3A]'
                                : 'text-[#52615B]'
                          }`}
                        >
                          {formatMoney(item.walletBalance, sym)}
                        </p>
                        {item.outstandingDebt > 0 && (
                          <p className="text-[11px] text-red-700">Debt owing</p>
                        )}
                      </td>
                      <td
                        className="px-5 py-3 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openAddOrderForCustomer(c)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#0E4B3A] text-white text-xs font-medium hover:bg-[#0A382B] transition-colors cursor-pointer mr-1"
                            title={`Add order for ${c.fullName}`}
                          >
                            <Plus className="w-3 h-3" />
                            <span>Order</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onQuickPaymentForCustomer(c.id)}
                            className="p-1.5 rounded-md text-[#0E4B3A] hover:bg-[#E9EFEA] transition-colors cursor-pointer"
                            title="Record Payment"
                          >
                            <Wallet className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(c)}
                            className="p-1.5 rounded-md text-[#52615B] hover:bg-[#F1F3F1] hover:text-[#14201C] transition-colors cursor-pointer"
                            title="Edit Customer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(c)}
                            className="p-1.5 rounded-md text-[#52615B] hover:bg-red-50 hover:text-red-700 transition-colors cursor-pointer"
                            title="Delete Customer"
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

      {/* Add / Edit Customer Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Customer' : 'Register Customer'}
        subtitle="Customer accounts are managed exclusively by the business owner."
        size="md"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {formError}
            </div>
          )}

          <div className="flex items-center gap-4">
            <SafeImage
              src={form.profileImageUrl}
              alt={form.fullName || 'Customer avatar'}
              fallbackText={form.fullName || 'C'}
              mode="avatar"
              className="w-16 h-16 rounded-full object-cover"
            />
            <div className="flex-1 space-y-2">
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#CBD3CE] bg-white text-xs font-medium text-[#14201C] hover:bg-[#F1F3F1] cursor-pointer transition-colors">
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Photo</span>
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => void handleImageUpload(e)}
                />
              </label>
              <input
                type="url"
                value={form.profileImageUrl.startsWith('data:') ? '' : form.profileImageUrl}
                onChange={(e) => setForm((prev) => ({ ...prev, profileImageUrl: e.target.value }))}
                placeholder="Or paste HTTPS image URL"
                className="w-full px-3 py-1.5 text-xs border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#52615B] mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={form.fullName}
                onChange={(e) => setForm((p) => ({ ...p, fullName: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
                placeholder="e.g. Amara Okafor"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52615B] mb-1">Customer ID *</label>
              <input
                type="text"
                required
                value={form.customerCode}
                onChange={(e) => setForm((p) => ({ ...p, customerCode: e.target.value }))}
                className="w-full px-3 py-2 text-sm font-mono border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
                placeholder="CLP-C001"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#52615B] mb-1">Phone Number</label>
              <input
                type="tel"
                value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
                placeholder="+1 555 012 3456"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52615B] mb-1">Registration Date *</label>
              <input
                type="date"
                required
                value={form.registrationDate}
                onChange={(e) => setForm((p) => ({ ...p, registrationDate: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#52615B] mb-1">
              Folder / Category
            </label>
            <select
              value={form.categoryId || ''}
              onChange={(e) => setForm((p) => ({ ...p, categoryId: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg bg-white focus:outline-none focus:border-[#0E4B3A]"
            >
              <option value="">Uncategorized (No folder)</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#52615B] mb-1">Address</label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
              placeholder="Street address, city, postal code"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#52615B] mb-1">Notes</label>
            <textarea
              rows={3}
              value={form.notes}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
              placeholder="Sizing preferences, courier notes, or special requests..."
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
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Register Customer'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Customer Analytics & Complete Financial Statement Drawer */}
      <Modal
        open={!!selectedAnalytics}
        onClose={() => setSelectedCustomerId(null)}
        title={selectedAnalytics?.customer.fullName || ''}
        subtitle={
          selectedAnalytics
            ? `${selectedAnalytics.customer.customerCode}${
                selectedAnalytics.customer.categoryId &&
                categoryById.get(selectedAnalytics.customer.categoryId)
                  ? ` · ${categoryById.get(selectedAnalytics.customer.categoryId)!.name}`
                  : ''
              } · Registered ${formatDateDisplay(selectedAnalytics.customer.registrationDate)}`
            : ''
        }
        size="xl"
        variant="drawer"
      >
        {selectedAnalytics && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[#E2E6E3]">
              <div className="flex items-center gap-4">
                <SafeImage
                  src={selectedAnalytics.customer.profileImageUrl}
                  alt={selectedAnalytics.customer.fullName}
                  fallbackText={selectedAnalytics.customer.fullName}
                  mode="avatar"
                  className="w-14 h-14 rounded-full object-cover"
                />
                <div className="text-sm space-y-0.5">
                  <p className="text-[#14201C]">{selectedAnalytics.customer.phone || 'No phone on file'}</p>
                  <p className="text-xs text-[#52615B]">
                    {selectedAnalytics.customer.address || 'No address on file'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => openAddOrderForCustomer(selectedAnalytics.customer)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0E4B3A] text-white text-xs font-medium hover:bg-[#0A382B] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Order</span>
                </button>
                <button
                  type="button"
                  onClick={() => onQuickPaymentForCustomer(selectedAnalytics.customer.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#0E4B3A] bg-white text-xs font-medium text-[#0E4B3A] hover:bg-[#E9EFEA] cursor-pointer"
                >
                  <Wallet className="w-3.5 h-3.5" />
                  <span>Add Money</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onOpenDocument({
                      kind: 'statement',
                      analytics: selectedAnalytics,
                      statement: selectedStatement,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#CBD3CE] bg-white text-xs font-medium text-[#14201C] hover:bg-[#F1F3F1] cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Export Statement</span>
                </button>
              </div>
            </div>

            {/* Complete Customer Analytics Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-[#F7F8F7] rounded-lg p-3.5">
                <p className="text-xs text-[#52615B]">Total Payments</p>
                <p className="font-mono-num text-base font-semibold text-[#14201C] mt-1">
                  {formatMoney(selectedAnalytics.totalPayments, sym)}
                </p>
              </div>
              <div className="bg-[#F7F8F7] rounded-lg p-3.5">
                <p className="text-xs text-[#52615B]">Total Orders</p>
                <p className="font-mono-num text-base font-semibold text-[#14201C] mt-1">
                  {selectedAnalytics.totalOrders}
                </p>
              </div>
              <div className="bg-[#F7F8F7] rounded-lg p-3.5">
                <p className="text-xs text-[#52615B]">Money Spent</p>
                <p className="font-mono-num text-base font-semibold text-[#14201C] mt-1">
                  {formatMoney(selectedAnalytics.totalMoneySpent, sym)}
                </p>
              </div>
              <div className="bg-[#F7F8F7] rounded-lg p-3.5">
                <p className="text-xs text-[#52615B]">Purchase Costs</p>
                <p className="font-mono-num text-base font-semibold text-[#14201C] mt-1">
                  {formatMoney(selectedAnalytics.totalPurchaseCosts, sym)}
                </p>
              </div>
              <div className="bg-[#F7F8F7] rounded-lg p-3.5">
                <p className="text-xs text-[#52615B]">Profit Earned</p>
                <p className="font-mono-num text-base font-semibold text-[#15803D] mt-1">
                  {formatMoney(selectedAnalytics.totalProfitEarned, sym)}
                </p>
              </div>
              <div className="bg-[#F7F8F7] rounded-lg p-3.5">
                <p className="text-xs text-[#52615B]">Refunds / Adjust.</p>
                <p className="font-mono-num text-base font-semibold text-[#14201C] mt-1">
                  {formatMoney(selectedAnalytics.totalRefundsAndAdjustments, sym)}
                </p>
              </div>
              <div className="bg-[#F7F8F7] rounded-lg p-3.5">
                <p className="text-xs text-[#52615B]">Remaining Balance</p>
                <p
                  className={`font-mono-num text-base font-semibold mt-1 ${
                    selectedAnalytics.walletBalance < 0 ? 'text-red-700' : 'text-[#0E4B3A]'
                  }`}
                >
                  {formatMoney(selectedAnalytics.walletBalance, sym)}
                </p>
              </div>
              <div className="bg-[#F7F8F7] rounded-lg p-3.5">
                <p className="text-xs text-[#52615B]">Outstanding Debt</p>
                <p
                  className={`font-mono-num text-base font-semibold mt-1 ${
                    selectedAnalytics.outstandingDebt > 0 ? 'text-red-700' : 'text-[#52615B]'
                  }`}
                >
                  {formatMoney(selectedAnalytics.outstandingDebt, sym)}
                </p>
              </div>
            </div>

            {selectedAnalytics.customer.notes && (
              <div className="text-sm text-[#52615B] bg-[#F7F8F7] rounded-lg p-3.5">
                <span className="font-medium text-[#14201C]">Notes: </span>
                {selectedAnalytics.customer.notes}
              </div>
            )}

            {/* Customer Orders Management */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                <div className="flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4 text-[#0E4B3A]" />
                  <h3 className="font-display text-xl font-semibold text-[#14201C]">
                    Customer Orders ({selectedCustomerOrders.length})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => openAddOrderForCustomer(selectedAnalytics.customer)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0E4B3A] text-white text-xs font-medium hover:bg-[#0A382B] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Order</span>
                </button>
              </div>

              {selectedCustomerOrders.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-2">
                  {(['all', ...ORDER_STATUS_LIST] as ('all' | OrderStatus)[]).map((st) => {
                    const count =
                      st === 'all'
                        ? selectedCustomerOrders.length
                        : selectedCustomerOrders.filter((o) => o.status === st).length;
                    const active = drawerOrderStatusFilter === st;
                    if (st !== 'all' && count === 0 && !active) return null;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setDrawerOrderStatusFilter(st)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#0E4B3A] text-white'
                            : 'bg-[#F1F3F1] text-[#52615B] hover:text-[#14201C]'
                        }`}
                      >
                        {st === 'all' ? 'All' : st} ({count})
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="border border-[#E2E6E3] rounded-xl overflow-x-auto">
                <table className="w-full text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-[#F7F8F7] border-b border-[#E2E6E3] text-xs font-medium text-[#52615B]">
                      <th className="text-left px-3.5 py-2.5">Product</th>
                      <th className="text-left px-3 py-2.5">Date</th>
                      <th className="text-right px-3 py-2.5">Cost</th>
                      <th className="text-right px-3 py-2.5">Charge</th>
                      <th className="text-right px-3 py-2.5">Profit</th>
                      <th className="text-left px-3 py-2.5">Status</th>
                      <th className="text-right px-3.5 py-2.5">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E6E3]">
                    {filteredCustomerOrders.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-[#52615B]">
                          {selectedCustomerOrders.length === 0
                            ? `No orders yet for ${selectedAnalytics.customer.fullName}. Click "New Order" above to add one.`
                            : 'No orders match the selected status filter.'}
                        </td>
                      </tr>
                    ) : (
                      filteredCustomerOrders.map((order) => (
                        <tr key={order.id} className="hover:bg-[#F7F8F7]/60 transition-colors">
                          <td className="px-3.5 py-2.5">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <SafeImage
                                src={order.productImageUrl}
                                alt={order.productName}
                                className="w-9 h-9 rounded-md object-cover border border-[#E2E6E3] shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="font-medium text-[#14201C] truncate max-w-[190px]">
                                  {order.productName}
                                </p>
                                <p className="text-[11px] font-mono text-[#52615B]">
                                  {order.orderNumber} · Qty {order.quantity}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-xs text-[#52615B] whitespace-nowrap">
                            {formatDateDisplay(order.shoppingDate)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono-num text-[#52615B] whitespace-nowrap">
                            {formatMoney(order.totalPurchaseCost, sym)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono-num text-[#14201C] font-medium whitespace-nowrap">
                            {formatMoney(order.totalCustomerCharge, sym)}
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-mono-num font-semibold whitespace-nowrap ${
                              order.status === OrderStatus.CANCELLED
                                ? 'text-[#52615B] line-through'
                                : order.totalProfit < 0
                                  ? 'text-red-700'
                                  : 'text-[#15803D]'
                            }`}
                          >
                            {formatMoney(order.totalProfit, sym)}
                            <p className="text-[10px] font-normal text-[#52615B]">
                              {formatMoney(order.profitPerProduct, sym)}/unit
                            </p>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <p className={`text-xs font-semibold ${ORDER_STATUS_STYLE[order.status]}`}>
                              {order.status}
                            </p>
                            {order.trackingNumber && (
                              <p className="text-[10px] font-mono text-[#52615B] truncate max-w-[110px]">
                                {order.trackingNumber}
                              </p>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-0.5">
                              <button
                                type="button"
                                onClick={() => setTrackingOrderId(order.id)}
                                className="p-1.5 rounded-md text-[#0E4B3A] hover:bg-[#E9EFEA] transition-colors cursor-pointer"
                                title="Update tracking & status"
                              >
                                <Truck className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenDocument({
                                    kind: 'invoice',
                                    order,
                                    customer: selectedAnalytics.customer,
                                  })
                                }
                                className="p-1.5 rounded-md text-[#52615B] hover:bg-[#F1F3F1] hover:text-[#14201C] transition-colors cursor-pointer"
                                title="Open invoice"
                              >
                                <FileText className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditOrder(order, selectedAnalytics.customer)}
                                className="p-1.5 rounded-md text-[#52615B] hover:bg-[#F1F3F1] hover:text-[#14201C] transition-colors cursor-pointer"
                                title="Edit order"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteOrder(order)}
                                className="p-1.5 rounded-md text-[#52615B] hover:bg-red-50 hover:text-red-700 transition-colors cursor-pointer"
                                title="Delete order"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Complete Financial Statement */}
            <div>
              <h3 className="font-display text-xl font-semibold text-[#14201C] mb-3">
                Complete Financial Statement
              </h3>
              <div className="border border-[#E2E6E3] rounded-xl overflow-x-auto">
                <table className="w-full text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-[#F7F8F7] border-b border-[#E2E6E3] text-xs font-medium text-[#52615B]">
                      <th className="text-left px-3.5 py-2.5">Date</th>
                      <th className="text-left px-3.5 py-2.5">Ref</th>
                      <th className="text-left px-3.5 py-2.5">Description</th>
                      <th className="text-right px-3.5 py-2.5">Credit</th>
                      <th className="text-right px-3.5 py-2.5">Debit</th>
                      <th className="text-right px-3.5 py-2.5">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E6E3]">
                    {selectedStatement.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-[#52615B]">
                          No transactions yet for this customer.
                        </td>
                      </tr>
                    ) : (
                      selectedStatement.map((entry) => (
                        <tr key={entry.id}>
                          <td className="px-3.5 py-2.5 whitespace-nowrap text-[#52615B]">
                            {formatDateDisplay(entry.date)}
                          </td>
                          <td className="px-3.5 py-2.5 font-mono text-xs text-[#14201C]">
                            {entry.reference}
                          </td>
                          <td className="px-3.5 py-2.5 text-[#14201C]">{entry.description}</td>
                          <td className="px-3.5 py-2.5 text-right font-mono-num text-[#15803D] whitespace-nowrap">
                            {entry.credit > 0 ? formatMoney(entry.credit, sym) : '—'}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono-num text-red-700 whitespace-nowrap">
                            {entry.debit > 0 ? formatMoney(entry.debit, sym) : '—'}
                          </td>
                          <td
                            className={`px-3.5 py-2.5 text-right font-mono-num font-semibold whitespace-nowrap ${
                              entry.runningBalance < 0 ? 'text-red-700' : 'text-[#14201C]'
                            }`}
                          >
                            {formatMoney(entry.runningBalance, sym)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        title="Delete Customer"
        size="sm"
      >
        <p className="text-sm text-[#52615B] leading-relaxed">
          Are you sure you want to delete{' '}
          <strong className="text-[#14201C]">{confirmDelete?.fullName}</strong>? Existing orders and
          wallet entries remain in the ledger unless removed separately.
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
            Delete Customer
          </button>
        </div>
      </Modal>

      {/* Add / Edit Order Modal (Locked to this Customer) */}
      <OrderFormModal
        open={orderModalOpen}
        onClose={() => {
          setOrderModalOpen(false);
          setEditingOrder(null);
        }}
        ownerId={ownerId}
        actorEmail={actorEmail}
        settings={settings}
        customers={customers}
        transactions={transactions}
        orders={orders}
        lockedCustomer={orderTargetCustomer}
        editingOrder={editingOrder}
        onNotify={onNotify}
      />

      {/* Order Tracking Drawer */}
      <OrderTrackingDrawer
        order={trackingOrder}
        onClose={() => setTrackingOrderId(null)}
        ownerId={ownerId}
        actorEmail={actorEmail}
        onNotify={onNotify}
      />

      {/* Delete Order Confirmation Modal */}
      <Modal
        open={!!confirmDeleteOrder}
        onClose={() => setConfirmDeleteOrder(null)}
        title="Delete Order"
        size="sm"
      >
        <p className="text-sm text-[#52615B] leading-relaxed">
          Delete order{' '}
          <strong className="font-mono text-[#14201C]">{confirmDeleteOrder?.orderNumber}</strong> (
          {confirmDeleteOrder?.productName})? The customer&apos;s wallet balance and profit totals
          will recalculate automatically.
        </p>
        <div className="flex items-center justify-end gap-2.5 mt-6">
          <button
            type="button"
            onClick={() => setConfirmDeleteOrder(null)}
            className="px-4 py-2 rounded-lg border border-[#CBD3CE] text-sm font-medium text-[#14201C] hover:bg-[#F1F3F1] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleDeleteOrder()}
            className="px-4 py-2 rounded-lg bg-red-700 text-white text-sm font-medium hover:bg-red-800 cursor-pointer"
          >
            Delete Order
          </button>
        </div>
      </Modal>

      {/* Create / Edit Folder Modal */}
      <FolderModal
        open={folderModalOpen}
        onClose={() => {
          setFolderModalOpen(false);
          setEditingFolder(null);
        }}
        ownerId={ownerId}
        actorEmail={actorEmail}
        editingCategory={editingFolder}
        onCreated={(newId) => setActiveFolderId(newId)}
        onNotify={onNotify}
      />

      {/* Delete Folder Confirmation Modal */}
      <Modal
        open={!!confirmDeleteFolder}
        onClose={() => setConfirmDeleteFolder(null)}
        title="Delete Folder"
        size="sm"
      >
        <p className="text-sm text-[#52615B] leading-relaxed">
          Delete the folder{' '}
          <strong className="text-[#14201C]">{confirmDeleteFolder?.name}</strong>? Any customers
          inside it will <strong className="text-[#14201C]">not</strong> be deleted — they will
          move safely to <strong>Uncategorized</strong> with all their orders and wallet balances
          intact.
        </p>
        <div className="flex items-center justify-end gap-2.5 mt-6">
          <button
            type="button"
            onClick={() => setConfirmDeleteFolder(null)}
            className="px-4 py-2 rounded-lg border border-[#CBD3CE] text-sm font-medium text-[#14201C] hover:bg-[#F1F3F1] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleDeleteFolder()}
            className="px-4 py-2 rounded-lg bg-red-700 text-white text-sm font-medium hover:bg-red-800 cursor-pointer"
          >
            Delete Folder
          </button>
        </div>
      </Modal>
    </div>
  );
}
