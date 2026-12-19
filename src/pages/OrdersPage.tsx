import React, { useEffect, useMemo, useState } from 'react';
import {
  ExternalLink,
  FileText,
  Pencil,
  Plus,
  Search,
  Trash2,
  Truck,
  Upload,
} from 'lucide-react';
import type { BrandedDocument } from '../components/DocumentModal';
import { Modal } from '../components/Modal';
import { SafeImage } from '../components/SafeImage';
import {
  computeCustomerAnalytics,
  computeOrderFinancials,
  formatDateDisplay,
  formatMoney,
} from '../lib/finance';
import {
  addTrackingUpdate,
  createOrder,
  deleteOrder,
  fetchTrackingEvents,
  updateOrder,
  type OrderInput,
} from '../lib/firestoreService';
import {
  compressImageToDataUrl,
  isValidImageInput,
  sanitizeHttpUrl,
  todayISO,
} from '../lib/validation';
import {
  ORDER_STATUS_LIST,
  OrderStatus,
  type BusinessSettings,
  type Customer,
  type Order,
  type TrackingEvent,
  type WalletTransaction,
} from '../types/models';

interface OrdersPageProps {
  ownerId: string;
  actorEmail: string;
  settings: BusinessSettings;
  customers: Customer[];
  transactions: WalletTransaction[];
  orders: Order[];
  autoOpenModal?: boolean;
  onModalConsumed?: () => void;
  onOpenDocument: (doc: BrandedDocument) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

const STATUS_STYLE: Record<OrderStatus, string> = {
  [OrderStatus.PENDING]: 'text-amber-800',
  [OrderStatus.PROCESSING]: 'text-sky-800',
  [OrderStatus.PURCHASED]: 'text-indigo-800',
  [OrderStatus.SHIPPED]: 'text-teal-800',
  [OrderStatus.DELIVERED]: 'text-emerald-800',
  [OrderStatus.CANCELLED]: 'text-red-700',
};

function makeOrderForm(customers: Customer[], nextNum: number): OrderInput {
  const first = customers[0];
  return {
    orderNumber: `CLP-${1000 + nextNum}`,
    customerId: first?.id || '',
    customerName: first?.fullName || '',
    productName: '',
    productImageUrl: '',
    quantity: 1,
    unitPurchaseCost: 0,
    unitSellingPrice: 0,
    shoppingDate: todayISO(),
    status: OrderStatus.PENDING,
    trackingCarrier: '',
    trackingNumber: '',
    trackingUrl: '',
    estimatedDelivery: '',
    notes: '',
  };
}

export function OrdersPage({
  ownerId,
  actorEmail,
  settings,
  customers,
  transactions,
  orders,
  autoOpenModal,
  onModalConsumed,
  onOpenDocument,
  onNotify,
}: OrdersPageProps) {
  const sym = settings.currencySymbol;
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Order | null>(null);
  const [form, setForm] = useState<OrderInput>(() => makeOrderForm(customers, orders.length + 1));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Order | null>(null);

  // Tracking Drawer state
  const [trackingOrder, setTrackingOrder] = useState<Order | null>(null);
  const [trackingEvents, setTrackingEvents] = useState<TrackingEvent[]>([]);
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [trackStatus, setTrackStatus] = useState<OrderStatus>(OrderStatus.PENDING);
  const [trackCarrier, setTrackCarrier] = useState('');
  const [trackNumber, setTrackNumber] = useState('');
  const [trackUrl, setTrackUrl] = useState('');
  const [trackEta, setTrackEta] = useState('');
  const [trackNote, setTrackNote] = useState('');
  const [trackLocation, setTrackLocation] = useState('');
  const [trackSaving, setTrackSaving] = useState(false);

  useEffect(() => {
    if (autoOpenModal) {
      setEditing(null);
      setForm(makeOrderForm(customers, orders.length + 1));
      setFormError(null);
      setModalOpen(true);
      onModalConsumed?.();
    }
  }, [autoOpenModal, customers, orders.length, onModalConsumed]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.productName.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        (o.trackingNumber || '').toLowerCase().includes(q)
      );
    });
  }, [orders, search, statusFilter]);

  const liveCalc = useMemo(
    () => computeOrderFinancials(form.quantity, form.unitPurchaseCost, form.unitSellingPrice),
    [form.quantity, form.unitPurchaseCost, form.unitSellingPrice]
  );

  const selectedCustomerBalance = useMemo(() => {
    const cust = customers.find((c) => c.id === form.customerId);
    if (!cust) return null;
    const base = computeCustomerAnalytics(cust, transactions, orders).walletBalance;
    const prevCharge =
      editing && editing.customerId === cust.id && editing.status !== OrderStatus.CANCELLED
        ? editing.totalCustomerCharge
        : 0;
    const newCharge = form.status === OrderStatus.CANCELLED ? 0 : liveCalc.totalCustomerCharge;
    return {
      current: base,
      projected: base + prevCharge - newCharge,
    };
  }, [customers, transactions, orders, form.customerId, form.status, editing, liveCalc.totalCustomerCharge]);

  const openCreate = () => {
    setEditing(null);
    setForm(makeOrderForm(customers, orders.length + 1));
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (order: Order) => {
    setEditing(order);
    setForm({
      orderNumber: order.orderNumber,
      customerId: order.customerId,
      customerName: order.customerName,
      productName: order.productName,
      productImageUrl: order.productImageUrl || '',
      quantity: order.quantity,
      unitPurchaseCost: order.unitPurchaseCost,
      unitSellingPrice: order.unitSellingPrice,
      shoppingDate: order.shoppingDate,
      status: order.status,
      trackingCarrier: order.trackingCarrier || '',
      trackingNumber: order.trackingNumber || '',
      trackingUrl: order.trackingUrl || '',
      estimatedDelivery: order.estimatedDelivery || '',
      notes: order.notes || '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const openTracking = async (order: Order) => {
    setTrackingOrder(order);
    setTrackStatus(order.status);
    setTrackCarrier(order.trackingCarrier || '');
    setTrackNumber(order.trackingNumber || '');
    setTrackUrl(order.trackingUrl || '');
    setTrackEta(order.estimatedDelivery || '');
    setTrackNote('');
    setTrackLocation('');
    setTrackingLoading(true);
    try {
      const events = await fetchTrackingEvents(ownerId, order.id);
      setTrackingEvents(events);
    } catch {
      setTrackingEvents([]);
    } finally {
      setTrackingLoading(false);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    try {
      const dataUrl = await compressImageToDataUrl(file, 200);
      setForm((p) => ({ ...p, productImageUrl: dataUrl }));
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not load image.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cust = customers.find((c) => c.id === form.customerId);
    if (!cust) {
      setFormError('Please select a customer.');
      return;
    }
    if (!form.productName.trim()) {
      setFormError('Product name is required.');
      return;
    }
    if (!isValidImageInput(form.productImageUrl)) {
      setFormError('Product image must be a valid HTTPS URL or uploaded image.');
      return;
    }
    const payload: OrderInput = {
      ...form,
      customerName: cust.fullName,
    };
    setSaving(true);
    try {
      if (editing) {
        await updateOrder(ownerId, actorEmail, editing, payload);
        onNotify(`Updated order ${form.orderNumber}`);
      } else {
        await createOrder(ownerId, actorEmail, payload);
        onNotify(`Created order ${form.orderNumber}`);
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save order.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveTracking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trackingOrder) return;
    setTrackSaving(true);
    try {
      await addTrackingUpdate(ownerId, actorEmail, trackingOrder, {
        status: trackStatus,
        trackingCarrier: trackCarrier,
        trackingNumber: trackNumber,
        trackingUrl: trackUrl,
        estimatedDelivery: trackEta,
        note: trackNote || `Updated status to ${trackStatus}`,
        location: trackLocation,
      });
      setTrackingOrder({
        ...trackingOrder,
        status: trackStatus,
        trackingCarrier: trackCarrier,
        trackingNumber: trackNumber,
        trackingUrl: trackUrl,
        estimatedDelivery: trackEta,
      });
      const events = await fetchTrackingEvents(ownerId, trackingOrder.id);
      setTrackingEvents(events);
      setTrackNote('');
      setTrackLocation('');
      onNotify(`Tracking updated for ${trackingOrder.orderNumber}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update tracking.', 'error');
    } finally {
      setTrackSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    try {
      await deleteOrder(ownerId, actorEmail, confirmDelete);
      onNotify(`Deleted order ${confirmDelete.orderNumber}`);
      setConfirmDelete(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete order.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#14201C] tracking-tight">
            Shopping Orders
          </h1>
          <p className="text-sm text-[#52615B] mt-1">
            Deducts selling price from the customer wallet automatically. Track costs, margins, and delivery.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          disabled={customers.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0E4B3A] text-white text-sm font-medium hover:bg-[#0A382B] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>New Order</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[#6B7A74] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order #, product, customer, tracking..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
          />
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="inline-flex items-center gap-1 p-1 bg-[#E9ECEA] rounded-lg">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                statusFilter === 'all' ? 'bg-white text-[#14201C] shadow-xs' : 'text-[#52615B]'
              }`}
            >
              All
            </button>
            {ORDER_STATUS_LIST.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                  statusFilter === s ? 'bg-white text-[#14201C] shadow-xs' : 'text-[#52615B]'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Orders Table */}
      <div className="bg-white border border-[#E2E6E3] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#F7F8F7] border-b border-[#E2E6E3] text-xs font-medium text-[#52615B]">
                <th className="text-left px-5 py-3">Order & Product</th>
                <th className="text-left px-4 py-3">Customer</th>
                <th className="text-right px-4 py-3">Purchase Cost</th>
                <th className="text-right px-4 py-3">Customer Charge</th>
                <th className="text-right px-4 py-3">Profit</th>
                <th className="text-left px-4 py-3">Status</th>
                <th className="text-right px-5 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E6E3]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-[#52615B]">
                    {customers.length === 0
                      ? 'Register a customer first before creating shopping orders.'
                      : 'No orders match the current view.'}
                  </td>
                </tr>
              ) : (
                filtered.map((order) => {
                  const customer = customers.find((c) => c.id === order.customerId);
                  return (
                    <tr key={order.id} className="hover:bg-[#F7F8F7]/60 transition-colors">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <SafeImage
                            src={order.productImageUrl}
                            alt={order.productName}
                            className="w-10 h-10 rounded-lg object-cover border border-[#E2E6E3]"
                          />
                          <div className="min-w-0">
                            <p className="font-medium text-[#14201C] truncate max-w-[230px]">
                              {order.productName}
                            </p>
                            <p className="text-xs text-[#52615B]">
                              <span className="font-mono">{order.orderNumber}</span> · Qty{' '}
                              {order.quantity} · {formatDateDisplay(order.shoppingDate)}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-[#14201C]">
                        {order.customerName}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num text-[#52615B] whitespace-nowrap">
                        {formatMoney(order.totalPurchaseCost, sym)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num font-medium text-[#14201C] whitespace-nowrap">
                        {formatMoney(order.totalCustomerCharge, sym)}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono-num font-semibold whitespace-nowrap ${
                          order.status === OrderStatus.CANCELLED
                            ? 'text-[#6B7A74] line-through'
                            : order.totalProfit < 0
                              ? 'text-red-700'
                              : 'text-[#15803D]'
                        }`}
                      >
                        <p>{formatMoney(order.totalProfit, sym)}</p>
                        <p className="text-[11px] font-normal text-[#52615B]">
                          {formatMoney(order.profitPerProduct, sym)} / unit
                        </p>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className={`text-xs font-semibold ${STATUS_STYLE[order.status]}`}>
                          {order.status}
                        </p>
                        {order.trackingNumber && (
                          <p className="text-[11px] font-mono text-[#52615B] mt-0.5 truncate max-w-[130px]">
                            {order.trackingNumber}
                          </p>
                        )}
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void openTracking(order)}
                            className="p-1.5 rounded-md text-[#0E4B3A] hover:bg-[#E9EFEA] transition-colors cursor-pointer"
                            title="Update Status & Tracking"
                          >
                            <Truck className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onOpenDocument({ kind: 'invoice', order, customer })
                            }
                            className="p-1.5 rounded-md text-[#0E4B3A] hover:bg-[#E9EFEA] transition-colors cursor-pointer"
                            title="Branded Invoice"
                          >
                            <FileText className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(order)}
                            className="p-1.5 rounded-md text-[#52615B] hover:bg-[#F1F3F1] hover:text-[#14201C] transition-colors cursor-pointer"
                            title="Edit Order"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(order)}
                            className="p-1.5 rounded-md text-[#52615B] hover:bg-red-50 hover:text-red-700 transition-colors cursor-pointer"
                            title="Delete Order"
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

      {/* Create / Edit Order Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Order · ${editing.orderNumber}` : 'Create Shopping Order'}
        subtitle="Customer wallet is deducted at the customer selling price, never the purchase cost."
        size="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-5">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {formError}
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#52615B] mb-1">Customer *</label>
              <select
                required
                value={form.customerId}
                onChange={(e) => {
                  const cust = customers.find((c) => c.id === e.target.value);
                  setForm((p) => ({
                    ...p,
                    customerId: e.target.value,
                    customerName: cust?.fullName || '',
                  }));
                }}
                className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg bg-white focus:outline-none focus:border-[#0E4B3A]"
              >
                <option value="">Select customer...</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName} ({c.customerCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52615B] mb-1">Order Number *</label>
              <input
                type="text"
                required
                value={form.orderNumber}
                onChange={(e) => setForm((p) => ({ ...p, orderNumber: e.target.value }))}
                className="w-full px-3 py-2 text-sm font-mono border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
              />
            </div>
          </div>

          <div className="flex items-start gap-4">
            <SafeImage
              src={form.productImageUrl}
              alt={form.productName || 'Product preview'}
              className="w-16 h-16 rounded-lg object-cover border border-[#E2E6E3]"
            />
            <div className="flex-1 space-y-2">
              <label className="block text-xs font-medium text-[#52615B]">Product Name *</label>
              <input
                type="text"
                required
                value={form.productName}
                onChange={(e) => setForm((p) => ({ ...p, productName: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
                placeholder="e.g. Structured Cognac Leather Tote"
              />
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#CBD3CE] bg-white text-xs font-medium text-[#14201C] hover:bg-[#F1F3F1] cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Image</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => void handleImageUpload(e)}
                  />
                </label>
                <input
                  type="url"
                  value={form.productImageUrl.startsWith('data:') ? '' : form.productImageUrl}
                  onChange={(e) => setForm((p) => ({ ...p, productImageUrl: e.target.value }))}
                  placeholder="Or paste product image URL"
                  className="flex-1 min-w-[180px] px-3 py-1.5 text-xs border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#52615B] mb-1">Quantity *</label>
              <input
                type="number"
                min="1"
                step="1"
                required
                value={form.quantity}
                onChange={(e) =>
                  setForm((p) => ({ ...p, quantity: Math.max(1, Number(e.target.value) || 0) }))
                }
                className="w-full px-3 py-2 text-sm font-mono-num border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52615B] mb-1">
                Actual Purchase Cost / Unit *
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={form.unitPurchaseCost}
                onChange={(e) =>
                  setForm((p) => ({ ...p, unitPurchaseCost: Number(e.target.value) || 0 }))
                }
                className="w-full px-3 py-2 text-sm font-mono-num border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52615B] mb-1">
                Customer Selling Price / Unit *
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={form.unitSellingPrice}
                onChange={(e) =>
                  setForm((p) => ({ ...p, unitSellingPrice: Number(e.target.value) || 0 }))
                }
                className="w-full px-3 py-2 text-sm font-mono-num border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
              />
            </div>
          </div>

          {/* Live Automatic Financial Preview */}
          <div className="bg-[#F7F8F7] border border-[#E2E6E3] rounded-xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <p className="text-[11px] text-[#52615B]">Total Purchase Cost</p>
              <p className="font-mono-num text-sm font-semibold text-[#14201C] mt-0.5">
                {formatMoney(liveCalc.totalPurchaseCost, sym)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#52615B]">Total Customer Charge</p>
              <p className="font-mono-num text-sm font-semibold text-[#14201C] mt-0.5">
                {formatMoney(liveCalc.totalCustomerCharge, sym)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#52615B]">Profit per Product</p>
              <p
                className={`font-mono-num text-sm font-semibold mt-0.5 ${
                  liveCalc.profitPerProduct < 0 ? 'text-red-700' : 'text-[#15803D]'
                }`}
              >
                {formatMoney(liveCalc.profitPerProduct, sym)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#52615B]">Total Order Profit</p>
              <p
                className={`font-mono-num text-sm font-semibold mt-0.5 ${
                  liveCalc.totalProfit < 0 ? 'text-red-700' : 'text-[#15803D]'
                }`}
              >
                {formatMoney(liveCalc.totalProfit, sym)}
              </p>
            </div>
          </div>

          {selectedCustomerBalance && (
            <p className="text-xs text-[#52615B]">
              Projected wallet balance after this order:{' '}
              <strong
                className={`font-mono-num ${
                  selectedCustomerBalance.projected < 0 ? 'text-red-700' : 'text-[#0E4B3A]'
                }`}
              >
                {formatMoney(selectedCustomerBalance.projected, sym)}
              </strong>
              {selectedCustomerBalance.projected < 0
                ? ' (will show as customer debt)'
                : ' (remaining credit)'}
            </p>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#52615B] mb-1">Shopping Date *</label>
              <input
                type="date"
                required
                value={form.shoppingDate}
                onChange={(e) => setForm((p) => ({ ...p, shoppingDate: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52615B] mb-1">Order Status *</label>
              <select
                value={form.status}
                onChange={(e) => setForm((p) => ({ ...p, status: e.target.value as OrderStatus }))}
                className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg bg-white focus:outline-none focus:border-[#0E4B3A]"
              >
                {ORDER_STATUS_LIST.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#52615B] mb-1">Notes</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
              placeholder="Color, size, store receipt reference, or sourcing details..."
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
              {saving ? 'Saving...' : editing ? 'Save Order' : 'Create Order'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Order Tracking Drawer */}
      <Modal
        open={!!trackingOrder}
        onClose={() => setTrackingOrder(null)}
        title={`Tracking · ${trackingOrder?.orderNumber || ''}`}
        subtitle={trackingOrder ? `${trackingOrder.productName} — ${trackingOrder.customerName}` : ''}
        size="md"
        variant="drawer"
      >
        {trackingOrder && (
          <div className="space-y-6">
            <form onSubmit={handleSaveTracking} className="space-y-4 pb-6 border-b border-[#E2E6E3]">
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#52615B] mb-1">Order Status</label>
                  <select
                    value={trackStatus}
                    onChange={(e) => setTrackStatus(e.target.value as OrderStatus)}
                    className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg bg-white focus:outline-none focus:border-[#0E4B3A]"
                  >
                    {ORDER_STATUS_LIST.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52615B] mb-1">Est. Delivery</label>
                  <input
                    type="date"
                    value={trackEta}
                    onChange={(e) => setTrackEta(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#52615B] mb-1">Carrier / Courier</label>
                  <input
                    type="text"
                    value={trackCarrier}
                    onChange={(e) => setTrackCarrier(e.target.value)}
                    placeholder="DHL, FedEx, Local Rider..."
                    className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52615B] mb-1">Tracking Number</label>
                  <input
                    type="text"
                    value={trackNumber}
                    onChange={(e) => setTrackNumber(e.target.value)}
                    placeholder="e.g. DHL89420155"
                    className="w-full px-3 py-2 text-sm font-mono border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#52615B] mb-1">Tracking Link (URL)</label>
                <div className="flex items-center gap-2">
                  <input
                    type="url"
                    value={trackUrl}
                    onChange={(e) => setTrackUrl(e.target.value)}
                    placeholder="https://..."
                    className="flex-1 px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
                  />
                  {sanitizeHttpUrl(trackUrl) && (
                    <a
                      href={sanitizeHttpUrl(trackUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-2 rounded-lg border border-[#CBD3CE] text-[#0E4B3A] hover:bg-[#F1F3F1]"
                      title="Open tracking page"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  )}
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#52615B] mb-1">Location (optional)</label>
                  <input
                    type="text"
                    value={trackLocation}
                    onChange={(e) => setTrackLocation(e.target.value)}
                    placeholder="e.g. Lagos Sorting Hub"
                    className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52615B] mb-1">Update Note</label>
                  <input
                    type="text"
                    value={trackNote}
                    onChange={(e) => setTrackNote(e.target.value)}
                    placeholder="e.g. Dispatched from boutique"
                    className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={trackSaving}
                className="w-full py-2.5 rounded-lg bg-[#0E4B3A] text-white text-sm font-medium hover:bg-[#0A382B] disabled:opacity-60 cursor-pointer"
              >
                {trackSaving ? 'Saving Update...' : 'Save Tracking Update'}
              </button>
            </form>

            <div>
              <h3 className="font-display text-xl font-semibold text-[#14201C] mb-3">
                Tracking History
              </h3>
              {trackingLoading ? (
                <p className="text-xs text-[#52615B]">Loading history...</p>
              ) : trackingEvents.length === 0 ? (
                <p className="text-xs text-[#52615B] bg-[#F7F8F7] rounded-lg p-4">
                  No tracking updates logged yet. Save an update above to begin the timeline.
                </p>
              ) : (
                <ol className="space-y-4">
                  {trackingEvents.map((ev) => (
                    <li key={ev.id} className="pb-4 border-b border-[#F1F3F1] last:border-b-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-xs font-semibold ${STATUS_STYLE[ev.status]}`}>
                          {ev.status}
                        </span>
                        {ev.location && (
                          <span className="text-xs text-[#52615B]">{ev.location}</span>
                        )}
                      </div>
                      <p className="text-sm text-[#14201C] mt-1">{ev.note}</p>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        title="Delete Order"
        size="sm"
      >
        <p className="text-sm text-[#52615B] leading-relaxed">
          Delete order <strong className="font-mono text-[#14201C]">{confirmDelete?.orderNumber}</strong>{' '}
          ({confirmDelete?.productName})? To preserve history while refunding the customer&apos;s
          wallet charge, consider changing its status to <strong>Cancelled</strong> instead.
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
            Delete Order
          </button>
        </div>
      </Modal>
    </div>
  );
}
