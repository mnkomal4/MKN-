import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, TrendingUp, AlertTriangle } from 'lucide-react';
import type { Product, Shop, StockMovement, Transaction } from '../types/store';
import { formatCurrency } from '../lib/firebase';
import {
  exportSalesReportExcel,
  exportSalesReportPdf,
  getTxDateObj,
} from '../lib/exportUtils';

interface AnalyticsViewProps {
  shop: Shop;
  products: Product[];
  transactions: Transaction[];
  stockMovements: StockMovement[];
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  shop,
  products,
  transactions,
  stockMovements,
}) => {
  const [range, setRange] = useState<'today' | '7d' | '30d' | 'all'>('30d');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const filteredTx = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const days7 = startOfToday - 6 * 24 * 60 * 60 * 1000;
    const days30 = startOfToday - 29 * 24 * 60 * 60 * 1000;

    return transactions.filter((tx) => {
      const dt = getTxDateObj(tx).getTime();
      if (customStart && dt < new Date(customStart).getTime()) return false;
      if (customEnd && dt > new Date(customEnd).getTime() + 86399999) return false;
      if (customStart || customEnd) return true;

      if (range === 'today') return dt >= startOfToday;
      if (range === '7d') return dt >= days7;
      if (range === '30d') return dt >= days30;
      return true;
    });
  }, [transactions, range, customStart, customEnd]);

  const metrics = useMemo(() => {
    const paid = filteredTx.filter((t) => t.paymentStatus === 'paid');
    const revenue = paid.reduce((s, t) => s + t.grandTotal, 0);
    const profit = paid.reduce((s, t) => s + t.estimatedProfit, 0);
    const cashSales = paid
      .filter((t) => t.paymentMethod === 'cash')
      .reduce((s, t) => s + t.grandTotal, 0);
    const upiSales = paid
      .filter((t) => t.paymentMethod === 'upi' || t.paymentMethod === 'upi_qr')
      .reduce((s, t) => s + t.grandTotal, 0);
    const otherSales = Math.max(0, revenue - cashSales - upiSales);
    const avgBill = paid.length > 0 ? revenue / paid.length : 0;

    // Best-selling products
    const productStats = new Map<
      string,
      { name: string; qty: number; revenue: number; unit: string }
    >();
    for (const tx of paid) {
      for (const item of tx.items) {
        const prev = productStats.get(item.productId) || {
          name: item.name,
          qty: 0,
          revenue: 0,
          unit: item.unit,
        };
        prev.qty += item.quantity;
        prev.revenue += item.lineTotal;
        productStats.set(item.productId, prev);
      }
    }
    const bestSellers = Array.from(productStats.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 8);

    // Daily trend (last 7 days in filtered set)
    const dailyMap = new Map<string, number>();
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
      dailyMap.set(key, 0);
    }
    for (const tx of paid) {
      const key = getTxDateObj(tx).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
      });
      if (dailyMap.has(key)) {
        dailyMap.set(key, (dailyMap.get(key) || 0) + tx.grandTotal);
      }
    }
    const dailySeries = Array.from(dailyMap.entries()).map(([label, amount]) => ({
      label,
      amount,
    }));

    const purchaseSpend = stockMovements
      .filter((m) => m.type === 'purchase')
      .reduce((s, m) => s + Math.abs(m.quantityDelta) * (m.unitCost || 0), 0);

    return {
      totalBills: filteredTx.length,
      paidCount: paid.length,
      revenue,
      profit,
      avgBill,
      cashSales,
      upiSales,
      otherSales,
      bestSellers,
      dailySeries,
      purchaseSpend,
    };
  }, [filteredTx, stockMovements]);

  const lowStockProducts = useMemo(
    () => products.filter((p) => p.stock <= p.minStockAlert).slice(0, 10),
    [products]
  );

  const maxDaily = Math.max(100, ...metrics.dailySeries.map((d) => d.amount));
  const rangeLabel =
    customStart || customEnd
      ? `${customStart || 'Start'} to ${customEnd || 'Now'}`
      : range === 'today'
      ? 'Today'
      : range === '7d'
      ? 'Last 7 Days'
      : range === '30d'
      ? 'Last 30 Days'
      : 'All Time';

  return (
    <div className="space-y-4">
      {/* Header + Date Filter + Export Buttons */}
      <div className="bg-white border border-[#E2E8E1] rounded-xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-display font-bold text-[#112218]">
            Sales Reports & Store Analytics
          </h1>
          <p className="text-xs text-[#4A5D50]">
            Real-time revenue, gross profit, payment split, and inventory velocity.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#EFF4EE] rounded-lg border border-[#DCE5DC]">
            {[
              { id: 'today', label: 'Today' },
              { id: '7d', label: '7 Days' },
              { id: '30d', label: '30 Days' },
              { id: 'all', label: 'All' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setCustomStart('');
                  setCustomEnd('');
                  setRange(tab.id as typeof range);
                }}
                className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  !customStart && !customEnd && range === tab.id
                    ? 'bg-white text-[#0B5D3B] font-semibold'
                    : 'text-[#4A5D50]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <input
            type="date"
            value={customStart}
            onChange={(e) => setCustomStart(e.target.value)}
            aria-label="Start date"
            className="px-2.5 py-1.5 text-xs font-mono border border-[#DCE5DC] rounded-lg bg-[#F8FAF7]"
          />
          <input
            type="date"
            value={customEnd}
            onChange={(e) => setCustomEnd(e.target.value)}
            aria-label="End date"
            className="px-2.5 py-1.5 text-xs font-mono border border-[#DCE5DC] rounded-lg bg-[#F8FAF7]"
          />

          <button
            type="button"
            onClick={() => exportSalesReportExcel(filteredTx, shop.name)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#DCE5DC] text-xs font-semibold text-[#112218] hover:bg-[#F8FAF7] cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#0B5D3B]" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => exportSalesReportPdf(filteredTx, shop, rangeLabel)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0B5D3B] text-white text-xs font-semibold hover:bg-[#08472D] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            PDF Report
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white border border-[#E2E8E1] rounded-xl p-4">
          <div className="text-xs text-[#4A5D50]">Total Revenue</div>
          <div className="text-2xl font-display font-bold text-[#0B5D3B] tabular-nums mt-1">
            {formatCurrency(metrics.revenue)}
          </div>
          <div className="text-[11px] text-[#4A5D50] mt-0.5">{rangeLabel}</div>
        </div>
        <div className="bg-white border border-[#E2E8E1] rounded-xl p-4">
          <div className="text-xs text-[#4A5D50]">Estimated Gross Profit</div>
          <div className="text-2xl font-display font-bold text-[#112218] tabular-nums mt-1">
            {formatCurrency(metrics.profit)}
          </div>
          <div className="text-[11px] text-[#0B5D3B] tabular-nums mt-0.5">
            {metrics.revenue > 0
              ? `${((metrics.profit / metrics.revenue) * 100).toFixed(1)}% margin`
              : '0% margin'}
          </div>
        </div>
        <div className="bg-white border border-[#E2E8E1] rounded-xl p-4">
          <div className="text-xs text-[#4A5D50]">Total Bills</div>
          <div className="text-2xl font-display font-bold text-[#112218] tabular-nums mt-1">
            {metrics.totalBills}
          </div>
          <div className="text-[11px] text-[#4A5D50] mt-0.5">{metrics.paidCount} settled</div>
        </div>
        <div className="bg-white border border-[#E2E8E1] rounded-xl p-4">
          <div className="text-xs text-[#4A5D50]">Average Bill Value</div>
          <div className="text-2xl font-display font-bold text-[#112218] tabular-nums mt-1">
            {formatCurrency(metrics.avgBill)}
          </div>
        </div>
        <div className="bg-white border border-[#E2E8E1] rounded-xl p-4">
          <div className="text-xs text-[#4A5D50]">Purchase Spend Logged</div>
          <div className="text-2xl font-display font-bold text-[#B68D2C] tabular-nums mt-1">
            {formatCurrency(metrics.purchaseSpend)}
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* 7-Day Revenue SVG Bar Chart */}
        <div className="lg:col-span-8 bg-white border border-[#E2E8E1] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#0B5D3B]" />
              <h2 className="text-sm font-display font-bold text-[#112218]">
                7-Day Daily Sales Trajectory
              </h2>
            </div>
            <span className="text-xs text-[#4A5D50] font-mono tabular-nums">
              Peak: {formatCurrency(Math.max(...metrics.dailySeries.map((d) => d.amount)))}
            </span>
          </div>

          <div className="h-52 flex items-end justify-between gap-3 pt-4 px-2 border-b border-[#E2E8E1]">
            {metrics.dailySeries.map((bar) => {
              const pct = Math.max(4, Math.round((bar.amount / maxDaily) * 100));
              return (
                <div key={bar.label} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                  <div className="text-[10px] font-mono text-[#4A5D50] tabular-nums">
                    {bar.amount > 0 ? formatCurrency(bar.amount) : '—'}
                  </div>
                  <div
                    className="w-full max-w-[44px] rounded-t-md bg-[#0B5D3B] hover:bg-[#08472D] transition-all"
                    style={{ height: `${pct}%` }}
                    title={`${bar.label}: ${formatCurrency(bar.amount)}`}
                  />
                  <div className="text-[11px] text-[#4A5D50] pb-2 whitespace-nowrap">{bar.label}</div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Payment Breakdown */}
        <div className="lg:col-span-4 bg-white border border-[#E2E8E1] rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-display font-bold text-[#112218]">Payment Breakdown</h2>
          <div className="space-y-3.5 tabular-nums text-xs">
            {[
              { label: 'Cash Payments', value: metrics.cashSales, color: 'bg-[#0B5D3B]' },
              { label: 'UPI & QR Payments', value: metrics.upiSales, color: 'bg-[#B68D2C]' },
              { label: 'Card & Other', value: metrics.otherSales, color: 'bg-[#4A5D50]' },
            ].map((row) => {
              const pct = metrics.revenue > 0 ? Math.round((row.value / metrics.revenue) * 100) : 0;
              return (
                <div key={row.label} className="space-y-1.5">
                  <div className="flex justify-between">
                    <span className="font-medium text-[#112218]">{row.label}</span>
                    <span className="font-mono font-semibold text-[#112218]">
                      {formatCurrency(row.value)} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#EFF4EE] overflow-hidden">
                    <div className={`h-full ${row.color}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Tables: Best Sellers + Low Stock */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-[#E2E8E1] rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-display font-bold text-[#112218]">Best-Selling Products</h2>
          {metrics.bestSellers.length === 0 ? (
            <p className="text-xs text-[#4A5D50] py-6 text-center">
              No sales data recorded in this period yet.
            </p>
          ) : (
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8E1] text-[#4A5D50]">
                  <th className="py-2 font-semibold">Product</th>
                  <th className="py-2 text-right font-semibold">Qty Sold</th>
                  <th className="py-2 text-right font-semibold">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F1] tabular-nums">
                {metrics.bestSellers.map((item) => (
                  <tr key={item.name}>
                    <td className="py-2 font-medium text-[#112218]">{item.name}</td>
                    <td className="py-2 text-right font-mono text-[#4A5D50]">
                      {item.qty} {item.unit}
                    </td>
                    <td className="py-2 text-right font-mono font-semibold text-[#0B5D3B]">
                      {formatCurrency(item.revenue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="bg-white border border-[#E2E8E1] rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-[#B45309]" />
            <h2 className="text-sm font-display font-bold text-[#112218]">
              Low & Out-of-Stock Products
            </h2>
          </div>
          {lowStockProducts.length === 0 ? (
            <p className="text-xs text-[#0B5D3B] py-6 text-center">
              All products are stocked above their minimum alert thresholds.
            </p>
          ) : (
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8E1] text-[#4A5D50]">
                  <th className="py-2 font-semibold">Product</th>
                  <th className="py-2 text-right font-semibold">Current Stock</th>
                  <th className="py-2 text-right font-semibold">Min Alert</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F1] tabular-nums">
                {lowStockProducts.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2 font-medium text-[#112218]">{p.name}</td>
                    <td
                      className={`py-2 text-right font-mono font-semibold ${
                        p.stock <= 0 ? 'text-[#B91C1C]' : 'text-[#B45309]'
                      }`}
                    >
                      {p.stock} {p.unit}
                    </td>
                    <td className="py-2 text-right font-mono text-[#4A5D50]">
                      {p.minStockAlert} {p.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
