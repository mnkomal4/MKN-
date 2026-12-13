import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Banknote,
  QrCode,
  Smartphone,
  CreditCard,
  Wallet,
  X,
  CheckCircle2,
  WifiOff,
  ShieldAlert,
} from 'lucide-react';
import type { PaymentMethod, PaymentStatus, Shop } from '../types/store';
import { formatCurrency } from '../lib/firebase';

interface PaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  shop: Shop;
  grandTotal: number;
  invoiceNumber: string;
  isOnline: boolean;
  submitting: boolean;
  onConfirmPayment: (details: {
    paymentMethod: PaymentMethod;
    paymentStatus: PaymentStatus;
    cashReceived?: number;
    changeReturned?: number;
    upiReference?: string;
  }) => Promise<void>;
}

const METHOD_META: Record<PaymentMethod, { label: string; icon: React.FC<{ className?: string }> }> = {
  cash: { label: 'Cash', icon: Banknote },
  upi_qr: { label: 'UPI QR', icon: QrCode },
  upi: { label: 'UPI ID', icon: Smartphone },
  card: { label: 'Card', icon: CreditCard },
  other: { label: 'Other', icon: Wallet },
};

export const PaymentModal: React.FC<PaymentModalProps> = ({
  isOpen,
  onClose,
  shop,
  grandTotal,
  invoiceNumber,
  isOnline,
  submitting,
  onConfirmPayment,
}) => {
  const availableMethods = shop.paymentMethods?.length
    ? shop.paymentMethods
    : (['cash', 'upi_qr', 'upi', 'card', 'other'] as PaymentMethod[]);

  const [method, setMethod] = useState<PaymentMethod>(availableMethods[0] || 'cash');
  const [cashReceived, setCashReceived] = useState<string>(grandTotal.toFixed(2));
  const [upiRef, setUpiRef] = useState('');
  const [manualVerified, setManualVerified] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setCashReceived(String(Math.ceil(grandTotal)));
      setUpiRef('');
      setManualVerified(false);
      setError(null);
    }
  }, [isOpen, grandTotal]);

  useEffect(() => {
    if (!isOpen || (method !== 'upi_qr' && method !== 'upi')) return;
    const upiUri = `upi://pay?pa=${encodeURIComponent(shop.upiId || 'mknprovision@upi')}&pn=${encodeURIComponent(
      shop.upiMerchantName || shop.name
    )}&am=${grandTotal.toFixed(2)}&cu=INR&tn=${encodeURIComponent(invoiceNumber)}`;

    QRCode.toDataURL(upiUri, { width: 220, margin: 1, color: { dark: '#0B5D3B', light: '#FFFFFF' } })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [isOpen, method, shop.upiId, shop.upiMerchantName, shop.name, grandTotal, invoiceNumber]);

  if (!isOpen) return null;

  const numericCash = Number(cashReceived) || 0;
  const changeReturned = Math.max(0, Number((numericCash - grandTotal).toFixed(2)));
  const cashShortfall = method === 'cash' && numericCash < grandTotal;

  const handleComplete = async (savePending = false) => {
    setError(null);
    if (method === 'cash') {
      if (numericCash < grandTotal) {
        setError(`Cash received (${formatCurrency(numericCash)}) is less than bill total (${formatCurrency(grandTotal)}).`);
        return;
      }
      await onConfirmPayment({
        paymentMethod: 'cash',
        paymentStatus: 'paid',
        cashReceived: numericCash,
        changeReturned,
      });
      return;
    }

    if (method === 'upi_qr' || method === 'upi') {
      if (!isOnline || savePending) {
        await onConfirmPayment({
          paymentMethod: method,
          paymentStatus: 'pending_verification',
          upiReference: upiRef.trim() || undefined,
        });
        return;
      }
      if (!manualVerified) {
        setError('Please verify that the customer UPI payment has arrived in your store account before marking Paid.');
        return;
      }
      await onConfirmPayment({
        paymentMethod: method,
        paymentStatus: 'paid',
        upiReference: upiRef.trim() || undefined,
      });
      return;
    }

    await onConfirmPayment({
      paymentMethod: method,
      paymentStatus: isOnline ? 'paid' : 'pending_verification',
      upiReference: upiRef.trim() || undefined,
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-[#E2E8E1] rounded-xl max-w-lg w-full overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E2E8E1]">
          <div>
            <h2 className="text-lg font-display font-bold text-[#112218]">Complete Payment</h2>
            <p className="text-xs text-[#4A5D50] font-mono tabular-nums">
              Invoice {invoiceNumber} · Payable {formatCurrency(grandTotal)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close payment modal"
            className="p-2 rounded-lg text-[#4A5D50] hover:bg-[#EFF4EE] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[82vh] overflow-y-auto">
          {/* Amount Banner */}
          <div className="p-4 rounded-xl bg-[#0B5D3B] text-white flex items-center justify-between">
            <div>
              <div className="text-xs text-white/75">Grand Total Payable</div>
              <div className="text-3xl font-display font-bold tabular-nums">
                {formatCurrency(grandTotal)}
              </div>
            </div>
            <div className="text-right text-xs text-[#D4AF37] font-mono">{shop.name}</div>
          </div>

          {/* Payment Method Selector */}
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
            {availableMethods.map((m) => {
              const meta = METHOD_META[m] || METHOD_META.other;
              const Icon = meta.icon;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setMethod(m);
                    setError(null);
                  }}
                  className={`flex flex-col items-center justify-center gap-1.5 py-2.5 px-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    method === m
                      ? 'bg-[#EDF5F0] border-[#0B5D3B] text-[#0B5D3B]'
                      : 'bg-white border-[#E2E8E1] text-[#4A5D50] hover:border-[#0B5D3B]/40'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="whitespace-nowrap">{meta.label}</span>
                </button>
              );
            })}
          </div>

          {/* Cash Calculator */}
          {method === 'cash' && (
            <div className="space-y-3 p-4 rounded-xl bg-[#F8FAF7] border border-[#E2E8E1]">
              <label className="block text-xs font-semibold text-[#112218]">
                Cash Received from Customer (₹)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={cashReceived}
                onChange={(e) => setCashReceived(e.target.value)}
                className="w-full px-3.5 py-2.5 text-lg font-mono font-bold bg-white border border-[#CBD5CB] rounded-lg focus:outline-none focus:border-[#0B5D3B] tabular-nums"
              />
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setCashReceived(grandTotal.toFixed(2))}
                  className="px-2.5 py-1 text-xs font-mono rounded bg-white border border-[#CBD5CB] hover:border-[#0B5D3B] cursor-pointer"
                >
                  Exact ({formatCurrency(grandTotal)})
                </button>
                {[50, 100, 200, 500, 2000].map((note) => (
                  <button
                    key={note}
                    type="button"
                    onClick={() => setCashReceived(String(note))}
                    className="px-2.5 py-1 text-xs font-mono rounded bg-white border border-[#CBD5CB] hover:border-[#0B5D3B] cursor-pointer"
                  >
                    ₹{note}
                  </button>
                ))}
              </div>
              <div className="pt-2 border-t border-[#E2E8E1] flex items-center justify-between text-sm">
                <span className="text-[#4A5D50]">Balance / Change to Return</span>
                <span
                  className={`font-mono font-bold tabular-nums ${
                    cashShortfall ? 'text-[#B91C1C]' : 'text-[#0B5D3B]'
                  }`}
                >
                  {cashShortfall
                    ? `Short by ${formatCurrency(grandTotal - numericCash)}`
                    : formatCurrency(changeReturned)}
                </span>
              </div>
            </div>
          )}

          {/* UPI / UPI QR Mode */}
          {(method === 'upi_qr' || method === 'upi') && (
            <div className="space-y-4 p-4 rounded-xl bg-[#F8FAF7] border border-[#E2E8E1]">
              {!isOnline && (
                <div className="flex items-start gap-2.5 p-3 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E]">
                  <WifiOff className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Offline mode active: UPI payment verification requires internet connectivity. This
                    invoice will remain <strong>Pending Verification</strong> until synced and verified.
                  </span>
                </div>
              )}

              <div className="flex flex-col sm:flex-row items-center gap-4">
                {qrDataUrl && (
                  <div className="p-2.5 bg-white rounded-xl border border-[#DCE5DC] shrink-0">
                    <img
                      src={qrDataUrl}
                      alt="UPI Payment QR Code"
                      className="w-40 h-40"
                    />
                  </div>
                )}
                <div className="space-y-2 text-xs text-[#4A5D50] flex-1">
                  <div className="font-semibold text-[#112218] text-sm">
                    Scan with any UPI App (GPay, PhonePe, Paytm)
                  </div>
                  <div className="font-mono bg-white px-2.5 py-1.5 rounded border border-[#E2E8E1] text-[#0B5D3B] break-all">
                    UPI ID: {shop.upiId || 'mknprovision@upi'}
                  </div>
                  <div>
                    Amount locked to <strong className="text-[#112218] tabular-nums">{formatCurrency(grandTotal)}</strong>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#112218]">
                  UPI Transaction / UTR Reference (Optional)
                </label>
                <input
                  type="text"
                  value={upiRef}
                  onChange={(e) => setUpiRef(e.target.value)}
                  placeholder="e.g. 432918475612"
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#CBD5CB] rounded-lg focus:outline-none focus:border-[#0B5D3B]"
                />
              </div>

              {isOnline && (
                <label className="flex items-start gap-2.5 p-3 rounded-lg bg-white border border-[#DCE5DC] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={manualVerified}
                    onChange={(e) => setManualVerified(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-[#0B5D3B]"
                  />
                  <span className="text-xs text-[#112218] leading-relaxed">
                    I confirm that {formatCurrency(grandTotal)} has been received in the store UPI
                    account ({shop.upiId}).
                  </span>
                </label>
              )}
            </div>
          )}

          {/* Card / Other */}
          {(method === 'card' || method === 'other') && (
            <div className="space-y-3 p-4 rounded-xl bg-[#F8FAF7] border border-[#E2E8E1]">
              <label className="block text-xs font-semibold text-[#112218]">
                Payment Reference / Approval Code (Optional)
              </label>
              <input
                type="text"
                value={upiRef}
                onChange={(e) => setUpiRef(e.target.value)}
                placeholder="POS terminal slip or reference #"
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#CBD5CB] rounded-lg focus:outline-none focus:border-[#0B5D3B]"
              />
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-2.5 pt-2">
            {(method === 'upi_qr' || method === 'upi') && isOnline && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleComplete(true)}
                className="px-4 py-2.5 rounded-lg border border-[#CBD5CB] text-xs font-semibold text-[#4A5D50] hover:bg-[#F8FAF7] cursor-pointer"
              >
                Save Pending Verification
              </button>
            )}
            <button
              type="button"
              disabled={submitting || (method === 'cash' && cashShortfall)}
              onClick={() => handleComplete(false)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0B5D3B] hover:bg-[#08472D] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              {submitting
                ? 'Processing...'
                : !isOnline && (method === 'upi_qr' || method === 'upi')
                ? 'Save Pending Offline Bill'
                : 'Confirm & Generate Receipt'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
