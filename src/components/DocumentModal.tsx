import { Download, Printer } from 'lucide-react';
import {
  exportInvoicePdf,
  exportReceiptPdf,
  exportStatementPdf,
} from '../lib/exports';
import { formatDateDisplay, formatMoney } from '../lib/finance';
import type {
  BusinessSettings,
  Customer,
  CustomerAnalytics,
  Order,
  StatementEntry,
  WalletTransaction,
} from '../types/models';
import { Modal } from './Modal';
import { SafeImage } from './SafeImage';

export type BrandedDocument =
  | { kind: 'invoice'; order: Order; customer?: Customer }
  | { kind: 'receipt'; transaction: WalletTransaction; customer?: Customer; balanceAfter: number }
  | { kind: 'statement'; analytics: CustomerAnalytics; statement: StatementEntry[] };

interface DocumentModalProps {
  doc: BrandedDocument | null;
  settings: BusinessSettings;
  onClose: () => void;
}

export function DocumentModal({ doc, settings, onClose }: DocumentModalProps) {
  if (!doc) return null;

  const sym = settings.currencySymbol;
  const brandStyle = { backgroundColor: settings.primaryColor };

  const title =
    doc.kind === 'invoice'
      ? `Invoice · ${doc.order.orderNumber}`
      : doc.kind === 'receipt'
        ? `Receipt · ${doc.transaction.reference || doc.transaction.id.slice(0, 10).toUpperCase()}`
        : `Statement · ${doc.analytics.customer.fullName}`;

  const handleDownloadPdf = () => {
    if (doc.kind === 'invoice') {
      exportInvoicePdf(doc.order, doc.customer, settings);
    } else if (doc.kind === 'receipt') {
      exportReceiptPdf(doc.transaction, doc.customer, doc.balanceAfter, settings);
    } else {
      exportStatementPdf(doc.analytics, doc.statement, settings);
    }
  };

  return (
    <Modal open={true} onClose={onClose} title={title} size="xl">
      <div className="no-print flex flex-wrap items-center justify-end gap-2.5 pb-4 mb-5 border-b border-[#E2E6E3]">
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#CBD3CE] text-sm font-medium text-[#14201C] hover:bg-[#F1F3F1] transition-colors cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          <span>Print</span>
        </button>
        <button
          type="button"
          onClick={handleDownloadPdf}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0E4B3A] text-white text-sm font-medium hover:bg-[#0A382B] transition-colors cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>Download PDF</span>
        </button>
      </div>

      {/* Branded Document Canvas */}
      <div className="print-sheet border border-[#E2E6E3] rounded-xl overflow-hidden bg-white">
        <div
          className="px-7 py-6 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          style={brandStyle}
        >
          <div className="flex items-center gap-4 min-w-0">
            <SafeImage
              src={settings.logoUrl}
              alt={settings.businessName}
              mode="logo"
              className="w-12 h-12 rounded-lg object-cover border border-white/25"
            />
            <div className="min-w-0">
              <h3 className="font-display text-2xl sm:text-3xl font-semibold leading-none truncate">
                {settings.businessName}
              </h3>
              {settings.tagline && (
                <p className="text-xs text-white/80 mt-1.5 truncate">{settings.tagline}</p>
              )}
              <p className="text-[11px] text-white/75 mt-1 truncate">
                {[settings.phone, settings.email, settings.website].filter(Boolean).join(' · ') ||
                  'Personal Shopping & Order Management'}
              </p>
            </div>
          </div>

          <div className="sm:text-right shrink-0">
            <p className="text-xs font-semibold tracking-widest text-white/80 uppercase">
              {doc.kind === 'invoice'
                ? 'Customer Invoice'
                : doc.kind === 'receipt'
                  ? 'Payment Receipt'
                  : 'Financial Statement'}
            </p>
            <p className="font-mono-num text-sm font-medium mt-1">
              {doc.kind === 'invoice'
                ? doc.order.orderNumber
                : doc.kind === 'receipt'
                  ? doc.transaction.reference || doc.transaction.id.slice(0, 12).toUpperCase()
                  : doc.analytics.customer.customerCode}
            </p>
            <p className="text-xs text-white/80 mt-0.5">
              {doc.kind === 'invoice'
                ? formatDateDisplay(doc.order.shoppingDate)
                : doc.kind === 'receipt'
                  ? formatDateDisplay(doc.transaction.date)
                  : `Issued ${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`}
            </p>
          </div>
        </div>

        <div className="p-7 space-y-6">
          {doc.kind === 'invoice' && (
            <>
              <div className="grid sm:grid-cols-2 gap-6 text-sm">
                <div>
                  <p className="text-xs font-medium text-[#52615B] mb-1">Billed to</p>
                  <p className="font-semibold text-[#14201C]">{doc.order.customerName}</p>
                  {doc.customer?.customerCode && (
                    <p className="text-xs font-mono text-[#52615B] mt-0.5">
                      ID: {doc.customer.customerCode}
                    </p>
                  )}
                  {doc.customer?.phone && (
                    <p className="text-xs text-[#52615B] mt-0.5">{doc.customer.phone}</p>
                  )}
                  {doc.customer?.address && (
                    <p className="text-xs text-[#52615B] mt-0.5">{doc.customer.address}</p>
                  )}
                </div>
                <div className="sm:text-right">
                  <p className="text-xs font-medium text-[#52615B] mb-1">Order Details</p>
                  <p className="font-medium text-[#14201C]">Status: {doc.order.status}</p>
                  {doc.order.trackingNumber && (
                    <p className="text-xs text-[#52615B] mt-1">
                      {doc.order.trackingCarrier || 'Carrier'}:{' '}
                      <span className="font-mono">{doc.order.trackingNumber}</span>
                    </p>
                  )}
                  {doc.order.estimatedDelivery && (
                    <p className="text-xs text-[#52615B] mt-0.5">
                      Est. delivery: {formatDateDisplay(doc.order.estimatedDelivery)}
                    </p>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto border border-[#E2E6E3] rounded-lg">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-[#F7F8F7] border-b border-[#E2E6E3] text-xs font-medium text-[#52615B]">
                      <th className="text-left px-4 py-3">Item Description</th>
                      <th className="text-right px-4 py-3">Qty</th>
                      <th className="text-right px-4 py-3">Unit Price</th>
                      <th className="text-right px-4 py-3">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="px-4 py-4">
                        <div className="flex items-center gap-3">
                          <SafeImage
                            src={doc.order.productImageUrl}
                            alt={doc.order.productName}
                            className="w-10 h-10 rounded-md object-cover border border-[#E2E6E3]"
                          />
                          <div>
                            <p className="font-medium text-[#14201C]">{doc.order.productName}</p>
                            {doc.order.notes && (
                              <p className="text-xs text-[#52615B] mt-0.5">{doc.order.notes}</p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-4 text-right font-mono-num">{doc.order.quantity}</td>
                      <td className="px-4 py-4 text-right font-mono-num">
                        {formatMoney(doc.order.unitSellingPrice, sym)}
                      </td>
                      <td className="px-4 py-4 text-right font-mono-num font-semibold text-[#14201C]">
                        {formatMoney(doc.order.totalCustomerCharge, sym)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end">
                <div className="w-full max-w-xs space-y-2 text-sm">
                  <div className="flex items-center justify-between text-[#52615B]">
                    <span>Currency</span>
                    <span className="font-mono">{settings.currencyCode}</span>
                  </div>
                  <div
                    className="flex items-center justify-between pt-3 border-t-2 font-semibold text-base text-[#14201C]"
                    style={{ borderColor: settings.accentColor }}
                  >
                    <span>Total Customer Charge</span>
                    <span className="font-mono-num">
                      {formatMoney(doc.order.totalCustomerCharge, sym)}
                    </span>
                  </div>
                </div>
              </div>

              {settings.invoiceFooter && (
                <p className="pt-5 border-t border-[#E2E6E3] text-xs text-[#52615B] leading-relaxed">
                  {settings.invoiceFooter}
                </p>
              )}
            </>
          )}

          {doc.kind === 'receipt' && (
            <>
              <div className="grid sm:grid-cols-2 gap-6 text-sm pb-5 border-b border-[#E2E6E3]">
                <div>
                  <p className="text-xs font-medium text-[#52615B] mb-1">Received From</p>
                  <p className="font-semibold text-[#14201C]">{doc.transaction.customerName}</p>
                  {doc.customer?.customerCode && (
                    <p className="text-xs font-mono text-[#52615B] mt-0.5">
                      ID: {doc.customer.customerCode}
                    </p>
                  )}
                  {doc.customer?.phone && (
                    <p className="text-xs text-[#52615B] mt-0.5">{doc.customer.phone}</p>
                  )}
                </div>
                <div className="sm:text-right">
                  <p className="text-xs font-medium text-[#52615B] mb-1">Amount Recorded</p>
                  <p className="font-mono-num text-2xl font-semibold text-[#14201C]">
                    {formatMoney(doc.transaction.amount, sym)}
                  </p>
                  <p className="text-xs text-[#52615B] mt-0.5 capitalize">
                    {doc.transaction.type} · {doc.transaction.paymentMethod}
                  </p>
                </div>
              </div>

              <dl className="grid sm:grid-cols-2 gap-4 text-sm">
                <div className="bg-[#F7F8F7] rounded-lg p-3.5">
                  <dt className="text-xs text-[#52615B]">Payment Reference</dt>
                  <dd className="font-mono text-[#14201C] mt-1">
                    {doc.transaction.reference || '—'}
                  </dd>
                </div>
                <div className="bg-[#F7F8F7] rounded-lg p-3.5">
                  <dt className="text-xs text-[#52615B]">Current Wallet Balance</dt>
                  <dd
                    className={`font-mono-num font-semibold mt-1 ${
                      doc.balanceAfter < 0 ? 'text-red-700' : 'text-[#0E4B3A]'
                    }`}
                  >
                    {formatMoney(doc.balanceAfter, sym)}{' '}
                    <span className="text-xs font-sans font-normal text-[#52615B]">
                      {doc.balanceAfter < 0 ? '(Outstanding Debt)' : '(Available Credit)'}
                    </span>
                  </dd>
                </div>
              </dl>

              {doc.transaction.notes && (
                <div className="text-sm text-[#52615B]">
                  <p className="text-xs font-medium text-[#14201C] mb-1">Notes</p>
                  <p>{doc.transaction.notes}</p>
                </div>
              )}

              {settings.receiptFooter && (
                <p className="pt-5 border-t border-[#E2E6E3] text-xs text-[#52615B] leading-relaxed">
                  {settings.receiptFooter}
                </p>
              )}
            </>
          )}

          {doc.kind === 'statement' && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-5 border-b border-[#E2E6E3]">
                <div>
                  <p className="text-xs text-[#52615B]">Total Payments</p>
                  <p className="font-mono-num text-base font-semibold text-[#14201C] mt-1">
                    {formatMoney(doc.analytics.totalPayments, sym)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#52615B]">Shopping Charges</p>
                  <p className="font-mono-num text-base font-semibold text-[#14201C] mt-1">
                    {formatMoney(doc.analytics.totalMoneySpent, sym)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#52615B]">Orders Placed</p>
                  <p className="font-mono-num text-base font-semibold text-[#14201C] mt-1">
                    {doc.analytics.totalOrders}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#52615B]">Current Balance</p>
                  <p
                    className={`font-mono-num text-base font-semibold mt-1 ${
                      doc.analytics.walletBalance < 0 ? 'text-red-700' : 'text-[#15803D]'
                    }`}
                  >
                    {formatMoney(doc.analytics.walletBalance, sym)}
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto border border-[#E2E6E3] rounded-lg">
                <table className="w-full text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-[#F7F8F7] border-b border-[#E2E6E3] text-xs font-medium text-[#52615B]">
                      <th className="text-left px-3.5 py-2.5">Date</th>
                      <th className="text-left px-3.5 py-2.5">Reference</th>
                      <th className="text-left px-3.5 py-2.5">Description</th>
                      <th className="text-right px-3.5 py-2.5">Credit</th>
                      <th className="text-right px-3.5 py-2.5">Debit</th>
                      <th className="text-right px-3.5 py-2.5">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E6E3]">
                    {doc.statement.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-[#52615B]">
                          No wallet or order transactions recorded for this customer yet.
                        </td>
                      </tr>
                    ) : (
                      doc.statement.map((entry) => (
                        <tr key={entry.id}>
                          <td className="px-3.5 py-2.5 whitespace-nowrap text-[#52615B]">
                            {formatDateDisplay(entry.date)}
                          </td>
                          <td className="px-3.5 py-2.5 font-mono text-xs text-[#14201C]">
                            {entry.reference}
                          </td>
                          <td className="px-3.5 py-2.5 text-[#14201C]">{entry.description}</td>
                          <td className="px-3.5 py-2.5 text-right font-mono-num text-[#15803D]">
                            {entry.credit > 0 ? formatMoney(entry.credit, sym) : '—'}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono-num text-[#B91C1C]">
                            {entry.debit > 0 ? formatMoney(entry.debit, sym) : '—'}
                          </td>
                          <td
                            className={`px-3.5 py-2.5 text-right font-mono-num font-medium ${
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
            </>
          )}

          {settings.address && (
            <p className="text-[11px] text-[#52615B] text-center pt-2">{settings.address}</p>
          )}
        </div>
      </div>
    </Modal>
  );
}
