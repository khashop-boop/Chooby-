import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type {
  BusinessSettings,
  CategorySummary,
  Customer,
  CustomerAnalytics,
  DashboardSummary,
  Expense,
  Order,
  StatementEntry,
  WalletTransaction,
} from '../types/models';
import { formatDateDisplay, formatMoney } from './finance';

function hexToRgb(hex: string): [number, number, number] {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.slice(1) : '0E4B3A';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

function pdfCurrency(amount: number, symbol: string, fallbackCode = 'NGN'): string {
  // jsPDF built-in Helvetica lacks some Unicode symbols (like ₦, ₵); use ISO code prefix clearly
  const safeSymbol = /^[$\u00A3\u20AC\u00A5R]|^[A-Z]+\s?$/.test(symbol) ? symbol : `${fallbackCode} `;
  return formatMoney(amount, safeSymbol);
}

export function exportBusinessReportPdf(params: {
  settings: BusinessSettings;
  periodLabel: string;
  folderLabel?: string;
  summary: DashboardSummary;
  categoryRows?: CategorySummary[];
  customerRows: CustomerAnalytics[];
  orders: Order[];
  expenses: Expense[];
}) {
  const { settings, periodLabel, folderLabel, summary, categoryRows, customerRows, orders, expenses } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const primary = hexToRgb(settings.primaryColor);
  const sym = settings.currencySymbol;
  const code = settings.currencyCode;

  // Header band
  doc.setFillColor(primary[0], primary[1], primary[2]);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 86, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(settings.businessName, 40, 38);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Business Performance Report · ${periodLabel}${folderLabel ? ` · ${folderLabel}` : ''}`, 40, 56);
  doc.text(`Currency: ${code}  ·  Generated ${new Date().toLocaleDateString('en-US')}`, 40, 72);

  doc.setTextColor(20, 32, 28);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('Financial Summary', 40, 118);

  autoTable(doc, {
    startY: 128,
    theme: 'striped',
    headStyles: { fillColor: primary, textColor: 255, fontSize: 9 },
    styles: { fontSize: 9, cellPadding: 6 },
    head: [['Metric', 'Value', 'Metric', 'Value']],
    body: [
      ['Total Customers', String(summary.totalCustomers), 'Pending Orders', String(summary.pendingOrders)],
      ['Money Received', pdfCurrency(summary.totalMoneyReceived, sym), 'Completed Orders', String(summary.completedOrders)],
      ['Customer Charges (Sales)', pdfCurrency(summary.totalCustomerCharges, sym), 'Available Balances', pdfCurrency(summary.availableCustomerBalances, sym)],
      ['Actual Purchase Costs', pdfCurrency(summary.totalActualPurchaseCosts, sym), 'Outstanding Debts', pdfCurrency(summary.outstandingCustomerDebts, sym)],
      ['Gross Profit', pdfCurrency(summary.totalGrossProfit, sym), 'Operating Expenses', pdfCurrency(summary.totalOperatingExpenses, sym)],
      ['Net Profit', pdfCurrency(summary.netProfit, sym), 'Active Orders', String(summary.activeOrdersCount)],
    ],
  });

  let y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 280;
  y += 24;

  if (categoryRows && categoryRows.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('Performance by Folder / Category', 40, y);

    autoTable(doc, {
      startY: y + 10,
      theme: 'grid',
      headStyles: { fillColor: primary, textColor: 255, fontSize: 8.5 },
      styles: { fontSize: 8, cellPadding: 5 },
      head: [['Folder', 'Clients', 'Orders', 'Received', 'Charges', 'Costs', 'Profit', 'Debt']],
      body: categoryRows.map((cat) => [
        cat.name,
        String(cat.customerCount),
        String(cat.activeOrders),
        pdfCurrency(cat.totalMoneyReceived, sym),
        pdfCurrency(cat.totalCustomerCharges, sym),
        pdfCurrency(cat.totalActualPurchaseCosts, sym),
        pdfCurrency(cat.totalGrossProfit, sym),
        pdfCurrency(cat.outstandingDebts, sym),
      ]),
    });

    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 80) + 24;
    if (y > 680) {
      doc.addPage();
      y = 48;
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('Customer Performance', 40, y);

  autoTable(doc, {
    startY: y + 10,
    theme: 'grid',
    headStyles: { fillColor: primary, textColor: 255, fontSize: 8.5 },
    styles: { fontSize: 8, cellPadding: 5 },
    head: [['Customer', 'Orders', 'Payments', 'Charges', 'Costs', 'Profit', 'Balance']],
    body: customerRows.length
      ? customerRows.map((c) => [
          c.customer.fullName,
          String(c.totalOrders),
          pdfCurrency(c.totalPayments, sym),
          pdfCurrency(c.totalMoneySpent, sym),
          pdfCurrency(c.totalPurchaseCosts, sym),
          pdfCurrency(c.totalProfitEarned, sym),
          pdfCurrency(c.walletBalance, sym),
        ])
      : [['No customer activity for this period', '', '', '', '', '', '']],
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 80) + 24;
  if (y > 680) {
    doc.addPage();
    y = 48;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(`Orders (${orders.length})`, 40, y);
  autoTable(doc, {
    startY: y + 10,
    theme: 'striped',
    headStyles: { fillColor: primary, textColor: 255, fontSize: 8 },
    styles: { fontSize: 7.5, cellPadding: 4 },
    head: [['Order #', 'Date', 'Customer', 'Product', 'Qty', 'Cost', 'Charge', 'Profit', 'Status']],
    body: orders.length
      ? orders.map((o) => [
          o.orderNumber,
          o.shoppingDate,
          o.customerName,
          o.productName,
          String(o.quantity),
          pdfCurrency(o.totalPurchaseCost, sym),
          pdfCurrency(o.totalCustomerCharge, sym),
          pdfCurrency(o.totalProfit, sym),
          o.status,
        ])
      : [['No orders in this period', '', '', '', '', '', '', '', '']],
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 80) + 24;
  if (y > 680) {
    doc.addPage();
    y = 48;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(`Operating Expenses (${expenses.length})`, 40, y);
  autoTable(doc, {
    startY: y + 10,
    theme: 'striped',
    headStyles: { fillColor: primary, textColor: 255, fontSize: 8.5 },
    styles: { fontSize: 8, cellPadding: 5 },
    head: [['Date', 'Category', 'Title', 'Vendor', 'Amount']],
    body: expenses.length
      ? expenses.map((e) => [e.date, e.category, e.title, e.vendor || '—', pdfCurrency(e.amount, sym)])
      : [['No expenses recorded for this period', '', '', '', '']],
  });

  const safeName = periodLabel.replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`Chooby_Report_${safeName}.pdf`);
}

export function exportBusinessReportExcel(params: {
  settings: BusinessSettings;
  periodLabel: string;
  folderLabel?: string;
  summary: DashboardSummary;
  categoryRows?: CategorySummary[];
  customerRows: CustomerAnalytics[];
  orders: Order[];
  transactions: WalletTransaction[];
  expenses: Expense[];
}) {
  const { settings, periodLabel, folderLabel, summary, categoryRows, customerRows, orders, transactions, expenses } = params;
  const wb = XLSX.utils.book_new();

  const summarySheet = XLSX.utils.json_to_sheet([
    { Metric: 'Business Name', Value: settings.businessName },
    { Metric: 'Report Period', Value: periodLabel },
    { Metric: 'Folder Filter', Value: folderLabel || 'All Folders' },
    { Metric: 'Currency', Value: settings.currencyCode },
    { Metric: 'Total Customers', Value: summary.totalCustomers },
    { Metric: 'Total Money Received', Value: summary.totalMoneyReceived },
    { Metric: 'Total Customer Charges', Value: summary.totalCustomerCharges },
    { Metric: 'Total Actual Purchase Costs', Value: summary.totalActualPurchaseCosts },
    { Metric: 'Total Gross Profit', Value: summary.totalGrossProfit },
    { Metric: 'Total Operating Expenses', Value: summary.totalOperatingExpenses },
    { Metric: 'Net Profit', Value: summary.netProfit },
    { Metric: 'Outstanding Customer Debts', Value: summary.outstandingCustomerDebts },
    { Metric: 'Available Customer Balances', Value: summary.availableCustomerBalances },
    { Metric: 'Pending Orders', Value: summary.pendingOrders },
    { Metric: 'Completed Orders', Value: summary.completedOrders },
  ]);
  XLSX.utils.book_append_sheet(wb, summarySheet, 'Summary');

  if (categoryRows && categoryRows.length > 0) {
    const folderSheet = XLSX.utils.json_to_sheet(
      categoryRows.map((cat) => ({
        Folder: cat.name,
        Customers: cat.customerCount,
        'Active Orders': cat.activeOrders,
        'Money Received': cat.totalMoneyReceived,
        'Total Charges': cat.totalCustomerCharges,
        'Purchase Costs': cat.totalActualPurchaseCosts,
        'Gross Profit': cat.totalGrossProfit,
        'Available Balances': cat.availableBalances,
        'Outstanding Debts': cat.outstandingDebts,
      }))
    );
    XLSX.utils.book_append_sheet(wb, folderSheet, 'Folders');
  }

  const custSheet = XLSX.utils.json_to_sheet(
    customerRows.map((c) => ({
      'Customer ID': c.customer.customerCode,
      'Full Name': c.customer.fullName,
      Phone: c.customer.phone || '',
      'Total Payments': c.totalPayments,
      'Refunds & Adjustments': c.totalRefundsAndAdjustments,
      'Active Orders': c.totalOrders,
      'Total Charges': c.totalMoneySpent,
      'Purchase Costs': c.totalPurchaseCosts,
      'Profit Earned': c.totalProfitEarned,
      'Wallet Balance': c.walletBalance,
      'Outstanding Debt': c.outstandingDebt,
    }))
  );
  XLSX.utils.book_append_sheet(wb, custSheet, 'Customers');

  const orderSheet = XLSX.utils.json_to_sheet(
    orders.map((o) => ({
      'Order Number': o.orderNumber,
      Date: o.shoppingDate,
      Customer: o.customerName,
      Product: o.productName,
      Quantity: o.quantity,
      'Unit Purchase Cost': o.unitPurchaseCost,
      'Unit Selling Price': o.unitSellingPrice,
      'Total Purchase Cost': o.totalPurchaseCost,
      'Total Customer Charge': o.totalCustomerCharge,
      'Profit per Product': o.profitPerProduct,
      'Total Profit': o.totalProfit,
      Status: o.status,
      Carrier: o.trackingCarrier || '',
      'Tracking Number': o.trackingNumber || '',
    }))
  );
  XLSX.utils.book_append_sheet(wb, orderSheet, 'Orders');

  const txSheet = XLSX.utils.json_to_sheet(
    transactions.map((t) => ({
      Date: t.date,
      Customer: t.customerName,
      Type: t.type,
      Amount: t.amount,
      'Payment Method': t.paymentMethod,
      Reference: t.reference || '',
      Notes: t.notes || '',
    }))
  );
  XLSX.utils.book_append_sheet(wb, txSheet, 'Payments');

  const expSheet = XLSX.utils.json_to_sheet(
    expenses.map((e) => ({
      Date: e.date,
      Category: e.category,
      Title: e.title,
      Amount: e.amount,
      Vendor: e.vendor || '',
      Reference: e.reference || '',
      Notes: e.notes || '',
    }))
  );
  XLSX.utils.book_append_sheet(wb, expSheet, 'Expenses');

  const safeName = periodLabel.replace(/[^a-zA-Z0-9_-]/g, '_');
  XLSX.writeFile(wb, `Chooby_Report_${safeName}.xlsx`);
}

export function exportInvoicePdf(
  order: Order,
  customer: Customer | undefined,
  settings: BusinessSettings
) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const primary = hexToRgb(settings.primaryColor);
  const sym = settings.currencySymbol;

  doc.setFillColor(primary[0], primary[1], primary[2]);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 96, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text(settings.businessName, 40, 44);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  if (settings.tagline) doc.text(settings.tagline, 40, 62);
  doc.text([settings.phone, settings.email, settings.website].filter(Boolean).join('  ·  '), 40, 78);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('INVOICE', 475, 44);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(order.orderNumber, 475, 62);
  doc.text(formatDateDisplay(order.shoppingDate), 475, 78);

  doc.setTextColor(20, 32, 28);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('BILLED TO', 40, 132);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.text(order.customerName, 40, 148);
  doc.setFontSize(9.5);
  doc.setTextColor(82, 97, 91);
  if (customer?.customerCode) doc.text(`Customer ID: ${customer.customerCode}`, 40, 164);
  if (customer?.phone) doc.text(`Phone: ${customer.phone}`, 40, 178);
  if (customer?.address) doc.text(customer.address, 40, 192, { maxWidth: 260 });

  doc.setTextColor(20, 32, 28);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('ORDER STATUS', 380, 132);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.text(order.status, 380, 148);
  if (order.trackingNumber) {
    doc.setFontSize(9.5);
    doc.setTextColor(82, 97, 91);
    doc.text(`${order.trackingCarrier || 'Carrier'}: ${order.trackingNumber}`, 380, 164);
  }

  autoTable(doc, {
    startY: 228,
    theme: 'grid',
    headStyles: { fillColor: primary, textColor: 255, fontSize: 9.5 },
    styles: { fontSize: 10, cellPadding: 8 },
    head: [['Item Description', 'Qty', 'Unit Price', 'Line Total']],
    body: [
      [
        order.productName,
        String(order.quantity),
        pdfCurrency(order.unitSellingPrice, sym),
        pdfCurrency(order.totalCustomerCharge, sym),
      ],
    ],
  });

  const endY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 290) + 28;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(20, 32, 28);
  doc.text('Total Due:', 380, endY);
  doc.text(pdfCurrency(order.totalCustomerCharge, sym), 475, endY);

  if (settings.invoiceFooter) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(82, 97, 91);
    doc.text(settings.invoiceFooter, 40, 740, { maxWidth: 515 });
  }
  if (settings.address) {
    doc.setFontSize(8.5);
    doc.text(settings.address, 40, 772, { maxWidth: 515 });
  }

  doc.save(`Invoice_${order.orderNumber}.pdf`);
}

export function exportReceiptPdf(
  tx: WalletTransaction,
  customer: Customer | undefined,
  currentBalance: number,
  settings: BusinessSettings
) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const primary = hexToRgb(settings.primaryColor);
  const sym = settings.currencySymbol;

  doc.setFillColor(primary[0], primary[1], primary[2]);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 96, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text(settings.businessName, 40, 44);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  if (settings.tagline) doc.text(settings.tagline, 40, 62);
  doc.text([settings.phone, settings.email].filter(Boolean).join('  ·  '), 40, 78);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('RECEIPT', 475, 44);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(tx.reference || tx.id.slice(0, 12).toUpperCase(), 475, 62);
  doc.text(formatDateDisplay(tx.date), 475, 78);

  autoTable(doc, {
    startY: 136,
    theme: 'striped',
    headStyles: { fillColor: primary, textColor: 255, fontSize: 10 },
    styles: { fontSize: 10, cellPadding: 9 },
    head: [['Payment Detail', 'Information']],
    body: [
      ['Customer', `${tx.customerName}${customer?.customerCode ? ` (${customer.customerCode})` : ''}`],
      ['Transaction Type', tx.type.toUpperCase()],
      ['Payment Method', tx.paymentMethod],
      ['Reference', tx.reference || '—'],
      ['Date', formatDateDisplay(tx.date)],
      ['Amount', pdfCurrency(tx.amount, sym, settings.currencyCode)],
      ['Updated Wallet Balance', pdfCurrency(currentBalance, sym, settings.currencyCode)],
      ['Notes', tx.notes || '—'],
    ],
  });

  if (settings.receiptFooter) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(82, 97, 91);
    doc.text(settings.receiptFooter, 40, 740, { maxWidth: 515 });
  }

  doc.save(`Receipt_${(tx.reference || tx.id).replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
}

export function exportStatementPdf(
  analytics: CustomerAnalytics,
  statement: StatementEntry[],
  settings: BusinessSettings
) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const primary = hexToRgb(settings.primaryColor);
  const sym = settings.currencySymbol;

  doc.setFillColor(primary[0], primary[1], primary[2]);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 86, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(settings.businessName, 40, 38);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Customer Financial Statement · ${analytics.customer.fullName} (${analytics.customer.customerCode})`, 40, 56);
  doc.text(`Currency: ${settings.currencyCode} · Generated ${new Date().toLocaleDateString('en-US')}`, 40, 72);

  autoTable(doc, {
    startY: 112,
    theme: 'grid',
    headStyles: { fillColor: primary, textColor: 255, fontSize: 9 },
    styles: { fontSize: 9, cellPadding: 6 },
    head: [['Total Payments', 'Total Charges', 'Orders', 'Current Balance', 'Debt']],
    body: [
      [
        pdfCurrency(analytics.totalPayments, sym),
        pdfCurrency(analytics.totalMoneySpent, sym),
        String(analytics.totalOrders),
        pdfCurrency(analytics.walletBalance, sym),
        pdfCurrency(analytics.outstandingDebt, sym),
      ],
    ],
  });

  autoTable(doc, {
    startY: 186,
    theme: 'striped',
    headStyles: { fillColor: primary, textColor: 255, fontSize: 8.5 },
    styles: { fontSize: 8, cellPadding: 5 },
    head: [['Date', 'Reference', 'Description', 'Credit', 'Debit', 'Balance']],
    body: statement.length
      ? statement.map((e) => [
          e.date,
          e.reference,
          e.description,
          e.credit > 0 ? pdfCurrency(e.credit, sym) : '—',
          e.debit > 0 ? pdfCurrency(e.debit, sym) : '—',
          pdfCurrency(e.runningBalance, sym),
        ])
      : [['No ledger entries yet', '', '', '', '', '']],
  });

  doc.save(`Statement_${analytics.customer.customerCode}.pdf`);
}
