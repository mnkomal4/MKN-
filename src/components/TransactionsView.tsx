import React, { useMemo, useState } from 'react';
import {
  Search,
  Receipt,
  CheckCircle2,
  Clock,
  AlertCircle,
  Download,
  WifiOff,
  FileText,
} from 'lucide-react';
import type { Shop, Transaction } from '../types/store';
import { formatCurrency } from '../lib/firebase';
import { exportSalesReportExcel, formatTxDate } from '../lib/exportUtils';
import { ReceiptView } from './ReceiptView';

interface TransactionsViewProps {
  shop: Shop;
  transactions: Transaction[];
  isOnline: boolean;
  onVerifyPayment: (txId: string, status: 'paid' | 'failed', upiRef: string) => Promise<void>;
}

export const TransactionsView: React.FC<TransactionsViewProps> = ({
  shop,
  transactions,
  isOnline,
  onVerifyPayment,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'paid' | 'pending' | 'offline'>('all');
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
  const [verifyTx, setVerifyTx] = useState<Transaction | null>(null);
  const [verifyRef, setVerifyRef] = useState('');
  const [verifying, setVerifying] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (filter === 'paid' && tx.paymentStatus !== 'paid') return false;
      if (filter === 'pending' && tx.paymentStatus !== 'pending_verification') return false;
      if (filter === 'offline' && !tx.syncedFromOffline) return false;
      if (!q) return true;
      return (
        tx.invoiceNumber.toLowerCase().includes(q) ||
        tx.cashierName.toLowerCase().includes(q) ||
        tx.items.some((i) => i.name.toLowerCase().includes(q))
      );
    });
  }, [transactions, search, filter]);

  const submitVerify = async (status: 'paid' | 'failed') => {
    if (!verifyTx) return;
    setVerifying(true);
    try {
      await onVerifyPayment(verifyTx.id, status, verifyRef);
      setVerifyTx(null);
      setVerifyRef('');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#E2E8E1] rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-display font-bold text-[#112218]">
            Invoices & Transaction History
          </h1>
          <p className="text-xs text-[#4A5D50]">
            Historical bills preserve exact checkout prices even after catalog updates.
          </p>
        </div>
        <button
          type="button"
          onClick={() => exportSalesReportExcel(filtered, shop.name)}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#EFF4EE] hover:bg-[#DCE7DC] text-[#0B5D3B] text-xs font-semibold cursor-pointer shrink-0"
        >
          <Download className="w-4 h-4" />
          Export Excel
        </button>
      </div>

      {/* Filters & Search */}
      <div className="bg-white border border-[#E2E8E1] rounded-xl p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice #, cashier, or product..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-[#F8FAF7] border border-[#DCE5DC] rounded-lg focus:outline-none focus:border-[#0B5D3B]"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#EFF4EE] rounded-lg border border-[#DCE5DC]">
            {[
              { id: 'all', label: 'All Bills' },
              { id: 'paid', label: 'Paid' },
              { id: 'pending', label: 'Pending UPI' },
              { id: 'offline', label: 'Offline Synced' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id as typeof filter)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                  filter === tab.id
                    ? 'bg-white text-[#0B5D3B] font-semibold'
                    : 'text-[#4A5D50] hover:text-[#112218]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <FileText className="w-8 h-8 text-[#CBD5CB] mx-auto" />
            <p className="text-sm font-medium text-[#112218]">No matching transactions</p>
            <p className="text-xs text-[#4A5D50]">Completed bills will appear here immediately.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E2E8E1] text-[#4A5D50]">
                  <th className="py-2.5 px-3 font-semibold">Invoice #</th>
                  <th className="py-2.5 px-3 font-semibold">Date & Time</th>
                  <th className="py-2.5 px-3 font-semibold">Cashier</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Items</th>
                  <th className="py-2.5 px-3 font-semibold">Method</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Total</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F1] tabular-nums">
                {filtered.map((tx) => (
                  <tr key={tx.id} className="hover:bg-[#F8FAF7]">
                    <td className="py-2.5 px-3 font-mono font-semibold text-[#112218]">
                      {tx.invoiceNumber}
                      {tx.syncedFromOffline && (
                        <span className="ml-1.5 text-[10px] text-[#B68D2C] font-sans">
                          · Offline
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-[#4A5D50] whitespace-nowrap">
                      {formatTxDate(tx)}
                    </td>
                    <td className="py-2.5 px-3 text-[#112218]">{tx.cashierName}</td>
                    <td className="py-2.5 px-3 text-right font-mono">{tx.items.length}</td>
                    <td className="py-2.5 px-3 uppercase font-mono text-[#4A5D50]">
                      {tx.paymentMethod.replace('_', ' ')}
                    </td>
                    <td className="py-2.5 px-3">
                      {tx.paymentStatus === 'paid' ? (
                        <span className="inline-flex items-center gap-1 text-[#0B5D3B] font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Paid
                        </span>
                      ) : tx.paymentStatus === 'pending_verification' ? (
                        <span className="inline-flex items-center gap-1 text-[#B45309] font-medium">
                          <Clock className="w-3.5 h-3.5" />
                          Pending Verification
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#B91C1C] font-medium">
                          <AlertCircle className="w-3.5 h-3.5" />
                          Failed
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-[#0B5D3B]">
                      {formatCurrency(tx.grandTotal)}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-2">
                      {tx.paymentStatus === 'pending_verification' && (
                        <button
                          type="button"
                          disabled={!isOnline}
                          onClick={() => {
                            setVerifyTx(tx);
                            setVerifyRef(tx.upiReference || '');
                          }}
                          className="px-2.5 py-1 rounded bg-[#B68D2C] text-white font-semibold disabled:opacity-45 cursor-pointer"
                        >
                          Verify
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedTx(tx)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#DCE5DC] text-[#112218] hover:border-[#0B5D3B] font-medium cursor-pointer"
                      >
                        <Receipt className="w-3 h-3" />
                        Reprint
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedTx && (
        <ReceiptView
          transaction={selectedTx}
          shop={shop}
          onClose={() => setSelectedTx(null)}
        />
      )}

      {/* Verify Pending UPI Payment Modal */}
      {verifyTx && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8E1] rounded-xl max-w-md w-full p-5 space-y-4">
            <h3 className="text-base font-display font-bold text-[#112218]">
              Verify Pending Payment · {verifyTx.invoiceNumber}
            </h3>
            {!isOnline && (
              <div className="flex items-center gap-2 p-3 rounded-lg bg-[#FFFBEB] text-xs text-[#92400E]">
                <WifiOff className="w-4 h-4 shrink-0" />
                Connect to the internet to verify and settle pending UPI transactions.
              </div>
            )}
            <p className="text-xs text-[#4A5D50]">
              Bill Amount:{' '}
              <strong className="font-mono text-[#0B5D3B]">
                {formatCurrency(verifyTx.grandTotal)}
              </strong>
            </p>
            <div>
              <label className="block text-xs font-medium text-[#112218] mb-1">
                UPI UTR / Reference Number
              </label>
              <input
                type="text"
                value={verifyRef}
                onChange={(e) => setVerifyRef(e.target.value)}
                placeholder="Enter 12-digit UTR number"
                className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5CB] rounded-lg"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setVerifyTx(null)}
                className="px-3 py-2 text-xs font-medium border border-[#CBD5CB] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!isOnline || verifying}
                onClick={() => submitVerify('failed')}
                className="px-3 py-2 text-xs font-semibold bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA] rounded-lg cursor-pointer"
              >
                Mark Failed
              </button>
              <button
                type="button"
                disabled={!isOnline || verifying}
                onClick={() => submitVerify('paid')}
                className="px-4 py-2 text-xs font-semibold bg-[#0B5D3B] text-white rounded-lg cursor-pointer"
              >
                Confirm Paid
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
