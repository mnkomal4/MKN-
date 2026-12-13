import React from 'react';
import { Printer, Download, MessageCircle, Plus, X, CheckCircle2, Clock } from 'lucide-react';
import type { Shop, Transaction } from '../types/store';
import { MknLogo } from './MknLogo';
import { formatCurrency } from '../lib/firebase';
import { buildWhatsAppBillUrl, downloadBillPdf, formatTxDate } from '../lib/exportUtils';

interface ReceiptViewProps {
  transaction: Transaction;
  shop: Shop;
  onClose: () => void;
  onNewBill?: () => void;
}

export const ReceiptView: React.FC<ReceiptViewProps> = ({
  transaction,
  shop,
  onClose,
  onNewBill,
}) => {
  const whatsappUrl = buildWhatsAppBillUrl(transaction, shop);

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-[#E2E8E1] rounded-xl max-w-lg w-full overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E2E8E1] bg-[#F8FAF7]">
          <div className="flex items-center gap-2">
            {transaction.paymentStatus === 'paid' ? (
              <CheckCircle2 className="w-5 h-5 text-[#0B5D3B]" />
            ) : (
              <Clock className="w-5 h-5 text-[#B45309]" />
            )}
            <span className="text-sm font-display font-bold text-[#112218]">
              Digital Bill · {transaction.invoiceNumber}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt"
            className="p-1.5 rounded-lg text-[#4A5D50] hover:bg-[#E2E8E1]/50 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Printable Receipt Body */}
        <div className="p-5 overflow-y-auto flex-1">
          <div
            id="printable-receipt"
            className="bg-white border border-[#E2E8E1] rounded-lg p-5 space-y-4 text-xs text-[#112218]"
          >
            <div className="text-center space-y-1.5 pb-3 border-b border-dashed border-[#CBD5CB]">
              <div className="flex justify-center">
                <MknLogo size={40} />
              </div>
              <h3 className="text-base font-display font-bold tracking-tight text-[#0B5D3B]">
                {shop.name}
              </h3>
              {shop.address && <p className="text-[11px] text-[#4A5D50]">{shop.address}</p>}
              <div className="text-[11px] text-[#4A5D50]">
                {shop.phone && <span>Tel: {shop.phone}</span>}
                {shop.phone && shop.gstNumber && <span className="mx-1.5">·</span>}
                {shop.gstNumber && <span>GSTIN: {shop.gstNumber}</span>}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-y-1 text-[11px] pb-3 border-b border-dashed border-[#CBD5CB]">
              <div>
                <span className="text-[#4A5D50]">Invoice: </span>
                <span className="font-mono font-semibold">{transaction.invoiceNumber}</span>
              </div>
              <div className="text-right">
                <span className="text-[#4A5D50]">Cashier: </span>
                <span className="font-medium">{transaction.cashierName}</span>
              </div>
              <div>
                <span className="text-[#4A5D50]">Date: </span>
                <span className="tabular-nums">{formatTxDate(transaction)}</span>
              </div>
              <div className="text-right">
                <span className="text-[#4A5D50]">Payment: </span>
                <span className="font-semibold uppercase">
                  {transaction.paymentMethod.replace('_', ' ')}
                </span>
              </div>
            </div>

            {/* Line Items */}
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8E1] text-[11px] text-[#4A5D50]">
                  <th className="py-1.5 font-semibold">Item</th>
                  <th className="py-1.5 text-right font-semibold">Qty</th>
                  <th className="py-1.5 text-right font-semibold">Rate</th>
                  <th className="py-1.5 text-right font-semibold">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F1] tabular-nums">
                {transaction.items.map((item, idx) => (
                  <tr key={`${item.productId}-${idx}`}>
                    <td className="py-2 pr-2 font-medium text-[#112218]">{item.name}</td>
                    <td className="py-2 text-right font-mono">
                      {item.quantity} {item.unit}
                    </td>
                    <td className="py-2 text-right font-mono">
                      {formatCurrency(item.unitPrice)}
                    </td>
                    <td className="py-2 text-right font-mono font-semibold">
                      {formatCurrency(item.lineTotal)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Totals Breakdown */}
            <div className="pt-3 border-t border-dashed border-[#CBD5CB] space-y-1.5 tabular-nums">
              <div className="flex justify-between text-[#4A5D50]">
                <span>Subtotal</span>
                <span className="font-mono">{formatCurrency(transaction.subtotal)}</span>
              </div>
              {transaction.taxAmount > 0 && (
                <div className="flex justify-between text-[#4A5D50]">
                  <span>Tax (GST)</span>
                  <span className="font-mono">{formatCurrency(transaction.taxAmount)}</span>
                </div>
              )}
              {transaction.discountAmount > 0 && (
                <div className="flex justify-between text-[#0B5D3B]">
                  <span>Discount</span>
                  <span className="font-mono">-{formatCurrency(transaction.discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-display font-bold text-[#0B5D3B] pt-1.5 border-t border-[#E2E8E1]">
                <span>Grand Total</span>
                <span className="font-mono">{formatCurrency(transaction.grandTotal)}</span>
              </div>
              {transaction.paymentMethod === 'cash' &&
                typeof transaction.cashReceived === 'number' && (
                  <div className="pt-1 text-[11px] text-[#4A5D50] space-y-0.5">
                    <div className="flex justify-between">
                      <span>Cash Received</span>
                      <span className="font-mono">{formatCurrency(transaction.cashReceived)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Change Returned</span>
                      <span className="font-mono">
                        {formatCurrency(transaction.changeReturned ?? 0)}
                      </span>
                    </div>
                  </div>
                )}
              <div className="pt-2 flex items-center justify-between text-[11px]">
                <span className="text-[#4A5D50]">Payment Status</span>
                <span
                  className={`font-semibold ${
                    transaction.paymentStatus === 'paid' ? 'text-[#0B5D3B]' : 'text-[#B45309]'
                  }`}
                >
                  {transaction.paymentStatus === 'paid'
                    ? 'Paid & Verified'
                    : transaction.paymentStatus === 'pending_verification'
                    ? 'Pending Verification'
                    : 'Payment Failed'}
                </span>
              </div>
              {transaction.upiReference && (
                <div className="flex justify-between text-[11px] text-[#4A5D50]">
                  <span>Ref / UTR</span>
                  <span className="font-mono">{transaction.upiReference}</span>
                </div>
              )}
            </div>

            <div className="text-center pt-3 border-t border-dashed border-[#CBD5CB] text-[11px] text-[#4A5D50]">
              {shop.invoiceFooter || 'Thank you for shopping at MKN PROVISION STORE!'}
            </div>
          </div>
        </div>

        {/* Receipt Action Bar */}
        <div className="px-5 py-3.5 border-t border-[#E2E8E1] bg-[#F8FAF7] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-[#CBD5CB] text-xs font-semibold text-[#112218] hover:bg-[#EFF4EE] cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={() => downloadBillPdf(transaction, shop)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-[#CBD5CB] text-xs font-semibold text-[#112218] hover:bg-[#EFF4EE] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              PDF
            </button>
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#16A34A] text-white text-xs font-semibold hover:bg-[#15803D]"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              WhatsApp
            </a>
          </div>

          <button
            type="button"
            onClick={() => {
              if (onNewBill) onNewBill();
              else onClose();
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B5D3B] hover:bg-[#08472D] text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Bill
          </button>
        </div>
      </div>
    </div>
  );
};
