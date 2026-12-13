import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import type { Product, ProductUnit, Shop, Transaction } from '../types/store';

export function formatTxDate(tx: Transaction): string {
  if (tx.offlineTimestamp) {
    return new Date(tx.offlineTimestamp).toLocaleString('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  }
  const ts = tx.createdAt as { toDate?: () => Date } | string | number | undefined;
  if (ts && typeof ts === 'object' && typeof ts.toDate === 'function') {
    return ts.toDate().toLocaleString('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  }
  if (typeof ts === 'string' || typeof ts === 'number') {
    return new Date(ts).toLocaleString('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  }
  return new Date().toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function getTxDateObj(tx: Transaction): Date {
  if (tx.offlineTimestamp) return new Date(tx.offlineTimestamp);
  const ts = tx.createdAt as { toDate?: () => Date } | string | number | undefined;
  if (ts && typeof ts === 'object' && typeof ts.toDate === 'function') {
    return ts.toDate();
  }
  if (typeof ts === 'string' || typeof ts === 'number') {
    return new Date(ts);
  }
  return new Date();
}

function pdfCurrency(amount: number): string {
  return `Rs. ${amount.toFixed(2)}`;
}

export function downloadBillPdf(tx: Transaction, shop: Shop): void {
  const doc = new jsPDF({ unit: 'mm', format: [80, Math.max(150, 95 + tx.items.length * 10)] });
  let y = 10;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(shop.name || 'MKN PROVISION STORE', 40, y, { align: 'center' });
  y += 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  if (shop.address) {
    const addrLines = doc.splitTextToSize(shop.address, 68);
    doc.text(addrLines, 40, y, { align: 'center' });
    y += addrLines.length * 3.5;
  }
  if (shop.phone) {
    doc.text(`Tel: ${shop.phone}`, 40, y, { align: 'center' });
    y += 4;
  }
  if (shop.gstNumber) {
    doc.text(`GSTIN: ${shop.gstNumber}`, 40, y, { align: 'center' });
    y += 4;
  }

  doc.line(5, y, 75, y);
  y += 5;

  doc.setFont('helvetica', 'bold');
  doc.text(`Invoice: ${tx.invoiceNumber}`, 5, y);
  y += 4;
  doc.setFont('helvetica', 'normal');
  doc.text(`Date: ${formatTxDate(tx)}`, 5, y);
  y += 4;
  doc.text(`Cashier: ${tx.cashierName}`, 5, y);
  y += 4;
  doc.text(`Payment: ${tx.paymentMethod.toUpperCase()} (${tx.paymentStatus.replace('_', ' ')})`, 5, y);
  y += 4;

  doc.line(5, y, 75, y);
  y += 5;

  doc.setFont('helvetica', 'bold');
  doc.text('Item', 5, y);
  doc.text('Qty', 43, y, { align: 'right' });
  doc.text('Rate', 56, y, { align: 'right' });
  doc.text('Amt', 75, y, { align: 'right' });
  y += 4;
  doc.setFont('helvetica', 'normal');

  for (const item of tx.items) {
    const nameLines = doc.splitTextToSize(item.name, 34);
    doc.text(nameLines, 5, y);
    doc.text(`${item.quantity} ${item.unit}`, 43, y, { align: 'right' });
    doc.text(`${item.unitPrice.toFixed(2)}`, 56, y, { align: 'right' });
    doc.text(`${item.lineTotal.toFixed(2)}`, 75, y, { align: 'right' });
    y += Math.max(5, nameLines.length * 4);
  }

  y += 1;
  doc.line(5, y, 75, y);
  y += 5;

  doc.text('Subtotal:', 48, y, { align: 'right' });
  doc.text(pdfCurrency(tx.subtotal), 75, y, { align: 'right' });
  y += 4;

  if (tx.taxAmount > 0) {
    doc.text('Tax (GST):', 48, y, { align: 'right' });
    doc.text(pdfCurrency(tx.taxAmount), 75, y, { align: 'right' });
    y += 4;
  }

  if (tx.discountAmount > 0) {
    doc.text('Discount:', 48, y, { align: 'right' });
    doc.text(`-${pdfCurrency(tx.discountAmount)}`, 75, y, { align: 'right' });
    y += 4;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('TOTAL:', 48, y, { align: 'right' });
  doc.text(pdfCurrency(tx.grandTotal), 75, y, { align: 'right' });
  y += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  if (tx.paymentMethod === 'cash' && typeof tx.cashReceived === 'number') {
    doc.text(`Cash Received: ${pdfCurrency(tx.cashReceived)}`, 5, y);
    y += 4;
    doc.text(`Change Returned: ${pdfCurrency(tx.changeReturned ?? 0)}`, 5, y);
    y += 5;
  }

  doc.line(5, y, 75, y);
  y += 5;
  doc.text(shop.invoiceFooter || 'Thank you for shopping at MKN PROVISION STORE!', 40, y, {
    align: 'center',
  });

  doc.save(`${tx.invoiceNumber}.pdf`);
}

export function buildWhatsAppBillUrl(tx: Transaction, shop: Shop): string {
  const lines = [
    `*${shop.name}*`,
    `Invoice: ${tx.invoiceNumber}`,
    `Date: ${formatTxDate(tx)}`,
    '--------------------------------',
    ...tx.items.map(
      (it) => `${it.name} (${it.quantity} ${it.unit} x Rs.${it.unitPrice}) = Rs.${it.lineTotal.toFixed(2)}`
    ),
    '--------------------------------',
    `Subtotal: Rs.${tx.subtotal.toFixed(2)}`,
    ...(tx.taxAmount > 0 ? [`Tax: Rs.${tx.taxAmount.toFixed(2)}`] : []),
    ...(tx.discountAmount > 0 ? [`Discount: -Rs.${tx.discountAmount.toFixed(2)}`] : []),
    `*Grand Total: Rs.${tx.grandTotal.toFixed(2)}*`,
    `Payment: ${tx.paymentMethod.toUpperCase()} (${tx.paymentStatus.replace('_', ' ')})`,
    '',
    shop.invoiceFooter || 'Thank you for shopping with us!',
  ];
  return `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function exportProductsToExcel(products: Product[], shopName: string): void {
  const rows = products.map((p) => ({
    ID: p.id,
    Name: p.name,
    SKU: p.sku,
    PrimaryBarcode: p.primaryBarcode,
    AllBarcodes: p.barcodes.join(', '),
    Category: p.category,
    PurchasePrice: p.purchasePrice,
    SellingPrice: p.sellingPrice,
    TaxRatePercent: p.taxRate,
    Stock: p.stock,
    MinStockAlert: p.minStockAlert,
    Unit: p.unit,
    AllowDecimalQty: p.allowDecimalQty ? 'YES' : 'NO',
    Supplier: p.supplierName || '',
    ExpiryDate: p.expiryDate || '',
    Active: p.active ? 'YES' : 'NO',
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Inventory');
  XLSX.writeFile(wb, `${shopName.replace(/\s+/g, '_')}_Products.xlsx`);
}

export interface ParsedProductImportRow {
  name: string;
  sku: string;
  primaryBarcode: string;
  barcodes: string[];
  category: string;
  purchasePrice: number;
  sellingPrice: number;
  taxRate: number;
  stock: number;
  minStockAlert: number;
  unit: ProductUnit;
  allowDecimalQty: boolean;
  supplierName?: string;
  expiryDate?: string;
}

const VALID_UNITS: ProductUnit[] = ['pcs', 'pack', 'kg', 'g', 'L', 'ml'];

export async function parseImportedProductsFile(file: File): Promise<ParsedProductImportRow[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const firstSheet = wb.Sheets[wb.SheetNames[0]];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet);

  const parsed: ParsedProductImportRow[] = [];
  for (let i = 0; i < rawRows.length; i++) {
    const r = rawRows[i];
    const name = String(r.Name ?? r.name ?? r['Product Name'] ?? '').trim();
    if (!name) continue;
    const primaryBarcode = String(
      r.PrimaryBarcode ?? r.Barcode ?? r.barcode ?? `MKN${Date.now().toString().slice(-6)}${i}`
    ).trim();
    const extraRaw = String(r.AllBarcodes ?? r.barcodes ?? primaryBarcode);
    const barcodes = Array.from(
      new Set(
        extraRaw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      )
    );
    if (!barcodes.includes(primaryBarcode)) barcodes.unshift(primaryBarcode);

    const rawUnit = String(r.Unit ?? r.unit ?? 'pcs').trim() as ProductUnit;
    const unit: ProductUnit = VALID_UNITS.includes(rawUnit) ? rawUnit : 'pcs';
    const allowDecimalQty =
      String(r.AllowDecimalQty ?? '').toUpperCase() === 'YES' ||
      unit === 'kg' ||
      unit === 'L';

    parsed.push({
      name: name.slice(0, 140),
      sku: String(r.SKU ?? r.sku ?? `SKU-${i + 1}`).trim().slice(0, 64),
      primaryBarcode: primaryBarcode.slice(0, 64),
      barcodes: barcodes.slice(0, 10),
      category: String(r.Category ?? r.category ?? 'General').trim().slice(0, 64),
      purchasePrice: Math.max(0, Number(r.PurchasePrice ?? r.purchasePrice ?? 0) || 0),
      sellingPrice: Math.max(0, Number(r.SellingPrice ?? r.sellingPrice ?? 0) || 0),
      taxRate: Math.min(28, Math.max(0, Number(r.TaxRatePercent ?? r.taxRate ?? 0) || 0)),
      stock: Math.max(0, Number(r.Stock ?? r.stock ?? 0) || 0),
      minStockAlert: Math.max(0, Number(r.MinStockAlert ?? r.minStockAlert ?? 5) || 5),
      unit,
      allowDecimalQty,
      supplierName: r.Supplier ? String(r.Supplier).trim().slice(0, 120) : undefined,
      expiryDate: r.ExpiryDate ? String(r.ExpiryDate).trim().slice(0, 32) : undefined,
    });
  }
  return parsed;
}

export function exportSalesReportExcel(transactions: Transaction[], shopName: string): void {
  const rows = transactions.map((tx) => ({
    InvoiceNumber: tx.invoiceNumber,
    Date: formatTxDate(tx),
    Cashier: tx.cashierName,
    ItemCount: tx.items.length,
    Subtotal: tx.subtotal,
    TaxAmount: tx.taxAmount,
    DiscountAmount: tx.discountAmount,
    GrandTotal: tx.grandTotal,
    EstimatedProfit: tx.estimatedProfit,
    PaymentMethod: tx.paymentMethod.toUpperCase(),
    PaymentStatus: tx.paymentStatus,
    SyncedFromOffline: tx.syncedFromOffline ? 'YES' : 'NO',
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Sales Report');
  XLSX.writeFile(wb, `${shopName.replace(/\s+/g, '_')}_Sales_Report.xlsx`);
}

export function exportSalesReportPdf(
  transactions: Transaction[],
  shop: Shop,
  rangeLabel: string
): void {
  const doc = new jsPDF();
  let y = 16;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(`${shop.name} — Sales Analytics Report`, 14, y);
  y += 7;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Period: ${rangeLabel} | Generated: ${new Date().toLocaleString('en-IN')}`, 14, y);
  y += 8;

  const paid = transactions.filter((t) => t.paymentStatus === 'paid');
  const totalRevenue = paid.reduce((acc, t) => acc + t.grandTotal, 0);
  const totalProfit = paid.reduce((acc, t) => acc + t.estimatedProfit, 0);
  const avgBill = paid.length > 0 ? totalRevenue / paid.length : 0;

  doc.setFont('helvetica', 'bold');
  doc.text(
    `Total Bills: ${transactions.length}  |  Paid Revenue: Rs.${totalRevenue.toFixed(2)}  |  Est. Profit: Rs.${totalProfit.toFixed(2)}  |  Avg Bill: Rs.${avgBill.toFixed(2)}`,
    14,
    y
  );
  y += 8;
  doc.line(14, y, 196, y);
  y += 6;

  doc.setFontSize(9);
  doc.text('Invoice #', 14, y);
  doc.text('Date', 52, y);
  doc.text('Payment', 102, y);
  doc.text('Status', 132, y);
  doc.text('Total', 196, y, { align: 'right' });
  y += 5;

  doc.setFont('helvetica', 'normal');
  for (const tx of transactions.slice(0, 60)) {
    if (y > 275) {
      doc.addPage();
      y = 16;
    }
    doc.text(tx.invoiceNumber, 14, y);
    doc.text(formatTxDate(tx), 52, y);
    doc.text(tx.paymentMethod.toUpperCase(), 102, y);
    doc.text(tx.paymentStatus, 132, y);
    doc.text(`Rs.${tx.grandTotal.toFixed(2)}`, 196, y, { align: 'right' });
    y += 5.5;
  }

  doc.save(`${shop.name.replace(/\s+/g, '_')}_Sales_Report.pdf`);
}
