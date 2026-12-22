import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, Upload } from 'lucide-react';
import {
  computeCustomerAnalytics,
  computeOrderFinancials,
  formatMoney,
} from '../lib/finance';
import {
  addTrackingUpdate,
  createOrder,
  fetchTrackingEvents,
  updateOrder,
  type OrderInput,
} from '../lib/firestoreService';
import {
  compressImageToDataUrl,
  formatAmountInput,
  isValidImageInput,
  parseAmountInput,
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
import { Modal } from './Modal';
import { SafeImage } from './SafeImage';

export const ORDER_STATUS_STYLE: Record<OrderStatus, string> = {
  [OrderStatus.PENDING]: 'text-amber-800',
  [OrderStatus.PROCESSING]: 'text-sky-800',
  [OrderStatus.PURCHASED]: 'text-indigo-800',
  [OrderStatus.SHIPPED]: 'text-teal-800',
  [OrderStatus.DELIVERED]: 'text-emerald-800',
  [OrderStatus.CANCELLED]: 'text-red-700',
};

function makeEmptyOrderForm(
  customer: Customer | undefined,
  nextOrderSeq: number
): OrderInput {
  return {
    orderNumber: `CLP-${1000 + nextOrderSeq}`,
    customerId: customer?.id || '',
    customerName: customer?.fullName || '',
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

interface OrderFormModalProps {
  open: boolean;
  onClose: () => void;
  ownerId: string;
  actorEmail: string;
  settings: BusinessSettings;
  customers: Customer[];
  transactions: WalletTransaction[];
  orders: Order[];
  /** When provided, the order is locked/preselected to this customer */
  lockedCustomer?: Customer | null;
  /** When provided, edits this existing order */
  editingOrder?: Order | null;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function OrderFormModal({
  open,
  onClose,
  ownerId,
  actorEmail,
  settings,
  customers,
  transactions,
  orders,
  lockedCustomer,
  editingOrder,
  onNotify,
}: OrderFormModalProps) {
  const sym = settings.currencySymbol;
  const [form, setForm] = useState<OrderInput>(() =>
    makeEmptyOrderForm(lockedCustomer || customers[0], orders.length + 1)
  );
  const [quantityInput, setQuantityInput] = useState('');
  const [purchaseCostInput, setPurchaseCostInput] = useState('');
  const [sellingPriceInput, setSellingPriceInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const lastResetKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      lastResetKeyRef.current = null;
      return;
    }
    const resetKey = `${editingOrder?.id || 'new'}::${lockedCustomer?.id || 'any'}`;
    if (lastResetKeyRef.current === resetKey) return;
    lastResetKeyRef.current = resetKey;

    setFormError(null);
    if (editingOrder) {
      setForm({
        orderNumber: editingOrder.orderNumber,
        customerId: editingOrder.customerId,
        customerName: editingOrder.customerName,
        productName: editingOrder.productName,
        productImageUrl: editingOrder.productImageUrl || '',
        quantity: editingOrder.quantity,
        unitPurchaseCost: editingOrder.unitPurchaseCost,
        unitSellingPrice: editingOrder.unitSellingPrice,
        shoppingDate: editingOrder.shoppingDate,
        status: editingOrder.status,
        trackingCarrier: editingOrder.trackingCarrier || '',
        trackingNumber: editingOrder.trackingNumber || '',
        trackingUrl: editingOrder.trackingUrl || '',
        estimatedDelivery: editingOrder.estimatedDelivery || '',
        notes: editingOrder.notes || '',
      });
      setQuantityInput(
        editingOrder.quantity === 0 ? '' : String(editingOrder.quantity)
      );
      setPurchaseCostInput(
        editingOrder.unitPurchaseCost === 0
          ? ''
          : formatAmountInput(String(editingOrder.unitPurchaseCost))
      );
      setSellingPriceInput(
        editingOrder.unitSellingPrice === 0
          ? ''
          : formatAmountInput(String(editingOrder.unitSellingPrice))
      );
    } else {
      const target = lockedCustomer || customers[0];
      setForm({ ...makeEmptyOrderForm(target, orders.length + 1), quantity: 0 });
      setQuantityInput('');
      setPurchaseCostInput('');
      setSellingPriceInput('');
    }
  }, [open, editingOrder, lockedCustomer, customers, orders.length]);

  const liveCalc = useMemo(
    () =>
      computeOrderFinancials(
        form.quantity,
        form.unitPurchaseCost,
        form.unitSellingPrice
      ),
    [form.quantity, form.unitPurchaseCost, form.unitSellingPrice]
  );

  const selectedCustomerBalance = useMemo(() => {
    const cust = customers.find((c) => c.id === form.customerId);
    if (!cust) return null;
    const base = computeCustomerAnalytics(cust, transactions, orders).walletBalance;
    const prevCharge =
      editingOrder &&
      editingOrder.customerId === cust.id &&
      editingOrder.status !== OrderStatus.CANCELLED
        ? editingOrder.totalCustomerCharge
        : 0;
    const newCharge =
      form.status === OrderStatus.CANCELLED ? 0 : liveCalc.totalCustomerCharge;
    return {
      current: base,
      projected: base + prevCharge - newCharge,
    };
  }, [
    customers,
    transactions,
    orders,
    form.customerId,
    form.status,
    editingOrder,
    liveCalc.totalCustomerCharge,
  ]);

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
    const parsedQty = Number(quantityInput);
    if (quantityInput.trim() === '' || !Number.isInteger(parsedQty) || parsedQty < 1) {
      setFormError('Please enter a valid whole number quantity (1 or more).');
      return;
    }
    const parsedPurchaseCost = parseAmountInput(purchaseCostInput);
    if (!Number.isFinite(parsedPurchaseCost) || parsedPurchaseCost < 0) {
      setFormError('Please enter a valid purchase cost per unit.');
      return;
    }
    const parsedSellingPrice = parseAmountInput(sellingPriceInput);
    if (!Number.isFinite(parsedSellingPrice) || parsedSellingPrice < 0) {
      setFormError('Please enter a valid selling price per unit.');
      return;
    }

    const payload: OrderInput = {
      ...form,
      quantity: parsedQty,
      unitPurchaseCost: parsedPurchaseCost,
      unitSellingPrice: parsedSellingPrice,
      customerName: cust.fullName,
    };

    setSaving(true);
    try {
      if (editingOrder) {
        await updateOrder(ownerId, actorEmail, editingOrder, payload);
        onNotify(`Updated order ${form.orderNumber}`);
      } else {
        await createOrder(ownerId, actorEmail, payload);
        onNotify(`Added order ${form.orderNumber} for ${cust.fullName}`);
      }
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save order.');
    } finally {
      setSaving(false);
    }
  };

  const activeCustomer = customers.find((c) => c.id === form.customerId);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        editingOrder
          ? `Edit Order · ${editingOrder.orderNumber}`
          : lockedCustomer
            ? `New Order · ${lockedCustomer.fullName}`
            : 'Create Shopping Order'
      }
      subtitle="Customer wallet is deducted at the selling price, never the purchase cost."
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
            <label className="block text-xs font-medium text-[#52615B] mb-1">
              Customer *
            </label>
            {lockedCustomer && !editingOrder ? (
              <div className="px-3 py-2 text-sm border border-[#E2E6E3] bg-[#F7F8F7] rounded-lg text-[#14201C] font-medium">
                {lockedCustomer.fullName}{' '}
                <span className="font-mono text-xs text-[#52615B]">
                  ({lockedCustomer.customerCode})
                </span>
              </div>
            ) : (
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
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-[#52615B] mb-1">
              Order Number *
            </label>
            <input
              type="text"
              required
              value={form.orderNumber}
              onChange={(e) =>
                setForm((p) => ({ ...p, orderNumber: e.target.value }))
              }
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
            <label className="block text-xs font-medium text-[#52615B]">
              Product Name *
            </label>
            <input
              type="text"
              required
              value={form.productName}
              onChange={(e) =>
                setForm((p) => ({ ...p, productName: e.target.value }))
              }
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
                value={
                  form.productImageUrl.startsWith('data:')
                    ? ''
                    : form.productImageUrl
                }
                onChange={(e) =>
                  setForm((p) => ({ ...p, productImageUrl: e.target.value }))
                }
                placeholder="Or paste product image URL"
                className="flex-1 min-w-[180px] px-3 py-1.5 text-xs border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
              />
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="sm:max-w-[200px]">
            <label className="block text-xs font-medium text-[#52615B] mb-1">
              Quantity *
            </label>
            <input
              type="number"
              min="1"
              step="1"
              required
              placeholder="Enter quantity"
              value={quantityInput}
              onChange={(e) => {
                const raw = e.target.value;
                setQuantityInput(raw);
                const parsed = Number(raw);
                setForm((p) => ({
                  ...p,
                  quantity:
                    raw !== '' && Number.isFinite(parsed) && parsed >= 1 ? parsed : 0,
                }));
              }}
              className="w-full px-3 py-2 text-sm font-mono-num border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#52615B] mb-1">
                Actual Purchase Cost / Unit *
              </label>
              <input
                type="text"
                inputMode="decimal"
                autoComplete="off"
                required
                placeholder="e.g. 1,000 · 100,000 · 5,000,000"
                value={purchaseCostInput}
                onChange={(e) => {
                  const formatted = formatAmountInput(e.target.value);
                  setPurchaseCostInput(formatted);
                  const parsed = parseAmountInput(formatted);
                  setForm((p) => ({
                    ...p,
                    unitPurchaseCost:
                      Number.isFinite(parsed) && parsed >= 0 ? parsed : 0,
                  }));
                }}
                className="w-full px-3 py-2 text-sm font-mono-num border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
              />
              {Number.isFinite(parseAmountInput(purchaseCostInput)) &&
              parseAmountInput(purchaseCostInput) > 0 ? (
                <p className="text-[11px] font-mono-num text-[#0E4B3A] mt-1">
                  = {formatMoney(parseAmountInput(purchaseCostInput), sym)}
                </p>
              ) : (
                <p className="text-[11px] text-[#52615B] mt-1">
                  Commas add automatically: 1,000 · 100,000 · 5,000,000
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52615B] mb-1">
                Customer Selling Price / Unit *
              </label>
              <input
                type="text"
                inputMode="decimal"
                autoComplete="off"
                required
                placeholder="e.g. 1,000 · 100,000 · 5,000,000"
                value={sellingPriceInput}
                onChange={(e) => {
                  const formatted = formatAmountInput(e.target.value);
                  setSellingPriceInput(formatted);
                  const parsed = parseAmountInput(formatted);
                  setForm((p) => ({
                    ...p,
                    unitSellingPrice:
                      Number.isFinite(parsed) && parsed >= 0 ? parsed : 0,
                  }));
                }}
                className="w-full px-3 py-2 text-sm font-mono-num border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
              />
              {Number.isFinite(parseAmountInput(sellingPriceInput)) &&
              parseAmountInput(sellingPriceInput) > 0 ? (
                <p className="text-[11px] font-mono-num text-[#0E4B3A] mt-1">
                  = {formatMoney(parseAmountInput(sellingPriceInput), sym)}
                </p>
              ) : (
                <p className="text-[11px] text-[#52615B] mt-1">
                  Commas add automatically: 1,000 · 100,000 · 5,000,000
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Live Financial Preview */}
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

        {selectedCustomerBalance && activeCustomer && (
          <p className="text-xs text-[#52615B]">
            {activeCustomer.fullName}&apos;s projected wallet balance after this order:{' '}
            <strong
              className={`font-mono-num ${
                selectedCustomerBalance.projected < 0
                  ? 'text-red-700'
                  : 'text-[#0E4B3A]'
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
            <label className="block text-xs font-medium text-[#52615B] mb-1">
              Shopping Date *
            </label>
            <input
              type="date"
              required
              value={form.shoppingDate}
              onChange={(e) =>
                setForm((p) => ({ ...p, shoppingDate: e.target.value }))
              }
              className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#52615B] mb-1">
              Order Status *
            </label>
            <select
              value={form.status}
              onChange={(e) =>
                setForm((p) => ({ ...p, status: e.target.value as OrderStatus }))
              }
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
          <label className="block text-xs font-medium text-[#52615B] mb-1">
            Notes
          </label>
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
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-[#CBD3CE] text-sm font-medium text-[#14201C] hover:bg-[#F1F3F1] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-lg bg-[#0E4B3A] text-white text-sm font-medium hover:bg-[#0A382B] disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Saving...' : editingOrder ? 'Save Order' : 'Add Order'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

interface OrderTrackingDrawerProps {
  order: Order | null;
  onClose: () => void;
  ownerId: string;
  actorEmail: string;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function OrderTrackingDrawer({
  order,
  onClose,
  ownerId,
  actorEmail,
  onNotify,
}: OrderTrackingDrawerProps) {
  const [trackingEvents, setTrackingEvents] = useState<TrackingEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [trackStatus, setTrackStatus] = useState<OrderStatus>(OrderStatus.PENDING);
  const [trackCarrier, setTrackCarrier] = useState('');
  const [trackNumber, setTrackNumber] = useState('');
  const [trackUrl, setTrackUrl] = useState('');
  const [trackEta, setTrackEta] = useState('');
  const [trackNote, setTrackNote] = useState('');
  const [trackLocation, setTrackLocation] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!order) return;
    setTrackStatus(order.status);
    setTrackCarrier(order.trackingCarrier || '');
    setTrackNumber(order.trackingNumber || '');
    setTrackUrl(order.trackingUrl || '');
    setTrackEta(order.estimatedDelivery || '');
    setTrackNote('');
    setTrackLocation('');
    setLoading(true);
    fetchTrackingEvents(ownerId, order.id)
      .then((ev) => setTrackingEvents(ev))
      .catch(() => setTrackingEvents([]))
      .finally(() => setLoading(false));
  }, [order, ownerId]);

  const handleSaveTracking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order) return;
    setSaving(true);
    try {
      await addTrackingUpdate(ownerId, actorEmail, order, {
        status: trackStatus,
        trackingCarrier: trackCarrier,
        trackingNumber: trackNumber,
        trackingUrl: trackUrl,
        estimatedDelivery: trackEta,
        note: trackNote || `Updated status to ${trackStatus}`,
        location: trackLocation,
      });
      const events = await fetchTrackingEvents(ownerId, order.id);
      setTrackingEvents(events);
      setTrackNote('');
      setTrackLocation('');
      onNotify(`Tracking updated for ${order.orderNumber}`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Could not update tracking.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={!!order}
      onClose={onClose}
      title={`Tracking · ${order?.orderNumber || ''}`}
      subtitle={order ? `${order.productName} — ${order.customerName}` : ''}
      size="md"
      variant="drawer"
    >
      {order && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveTracking}
            className="space-y-4 pb-6 border-b border-[#E2E6E3]"
          >
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#52615B] mb-1">
                  Order Status
                </label>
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
                <label className="block text-xs font-medium text-[#52615B] mb-1">
                  Est. Delivery
                </label>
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
                <label className="block text-xs font-medium text-[#52615B] mb-1">
                  Carrier / Courier
                </label>
                <input
                  type="text"
                  value={trackCarrier}
                  onChange={(e) => setTrackCarrier(e.target.value)}
                  placeholder="DHL, FedEx, Local Rider..."
                  className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52615B] mb-1">
                  Tracking Number
                </label>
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
              <label className="block text-xs font-medium text-[#52615B] mb-1">
                Tracking Link (URL)
              </label>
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
                <label className="block text-xs font-medium text-[#52615B] mb-1">
                  Location (optional)
                </label>
                <input
                  type="text"
                  value={trackLocation}
                  onChange={(e) => setTrackLocation(e.target.value)}
                  placeholder="e.g. Lagos Sorting Hub"
                  className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52615B] mb-1">
                  Update Note
                </label>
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
              disabled={saving}
              className="w-full py-2.5 rounded-lg bg-[#0E4B3A] text-white text-sm font-medium hover:bg-[#0A382B] disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Saving Update...' : 'Save Tracking Update'}
            </button>
          </form>

          <div>
            <h3 className="font-display text-xl font-semibold text-[#14201C] mb-3">
              Tracking History
            </h3>
            {loading ? (
              <p className="text-xs text-[#52615B]">Loading history...</p>
            ) : trackingEvents.length === 0 ? (
              <p className="text-xs text-[#52615B] bg-[#F7F8F7] rounded-lg p-4">
                No tracking updates logged yet. Save an update above to begin the timeline.
              </p>
            ) : (
              <ol className="space-y-4">
                {trackingEvents.map((ev) => (
                  <li
                    key={ev.id}
                    className="pb-4 border-b border-[#F1F3F1] last:border-b-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs font-semibold ${ORDER_STATUS_STYLE[ev.status]}`}
                      >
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
  );
}
