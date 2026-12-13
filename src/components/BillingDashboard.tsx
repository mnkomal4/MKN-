import React, { useMemo, useState } from 'react';
import {
  Camera,
  Search,
  ShoppingCart,
  Receipt,
  Plus,
  Trash2,
  AlertCircle,
  Barcode,
  Clock,
  CreditCard,
  X,
} from 'lucide-react';
import type {
  CartItem,
  PaymentMethod,
  PaymentStatus,
  Product,
  ProductUnit,
  Shop,
  Transaction,
  UserAccount,
} from '../types/store';
import { formatCurrency, sanitizeId } from '../lib/firebase';
import { ProductVisual } from './MknLogo';
import { QuantityStepper } from './QuantityStepper';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { PaymentModal } from './PaymentModal';
import { ReceiptView } from './ReceiptView';
import { formatTxDate, getTxDateObj } from '../lib/exportUtils';

interface BillingDashboardProps {
  shop: Shop;
  user: UserAccount;
  products: Product[];
  transactions: Transaction[];
  isOnline: boolean;
  onCompleteSale: (txDraft: Omit<Transaction, 'createdAt' | 'updatedAt'>) => Promise<Transaction>;
  onQuickAddProduct?: (prefillBarcode?: string) => void;
  onOpenTransactionsHistory: () => void;
}

export const BillingDashboard: React.FC<BillingDashboardProps> = ({
  shop,
  user,
  products,
  transactions,
  isOnline,
  onCompleteSale,
  onQuickAddProduct,
  onOpenTransactionsHistory,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [barcodeInput, setBarcodeInput] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [discountMode, setDiscountMode] = useState<'flat' | 'percent'>('flat');
  const [discountValue, setDiscountValue] = useState<string>(
    shop.defaultDiscountPercent > 0 ? String(shop.defaultDiscountPercent) : '0'
  );
  const [applyTax, setApplyTax] = useState<boolean>(true);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [submittingPayment, setSubmittingPayment] = useState(false);
  const [completedReceipt, setCompletedReceipt] = useState<Transaction | null>(null);
  const [scanBanner, setScanBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [manualItemModal, setManualItemModal] = useState(false);
  const [manualName, setManualName] = useState('');
  const [manualPrice, setManualPrice] = useState('');
  const [manualUnit, setManualUnit] = useState<ProductUnit>('pcs');

  const activeProducts = useMemo(() => products.filter((p) => p.active), [products]);

  const categories = useMemo(() => {
    const cats = Array.from(new Set(activeProducts.map((p) => p.category)));
    return ['All', ...cats];
  }, [activeProducts]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeProducts.filter((p) => {
      const catMatch = selectedCategory === 'All' || p.category === selectedCategory;
      if (!catMatch) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.primaryBarcode.toLowerCase().includes(q) ||
        p.barcodes.some((b) => b.toLowerCase().includes(q))
      );
    });
  }, [activeProducts, selectedCategory, searchQuery]);

  // Daily Sales Metric (strictly derived from real transactions)
  const dailyStats = useMemo(() => {
    const todayStr = new Date().toDateString();
    const todaysPaid = transactions.filter(
      (tx) => tx.paymentStatus === 'paid' && getTxDateObj(tx).toDateString() === todayStr
    );
    return {
      revenue: todaysPaid.reduce((sum, tx) => sum + tx.grandTotal, 0),
      count: todaysPaid.length,
    };
  }, [transactions]);

  const addProductToCart = (product: Product): { ok: boolean; msg: string } => {
    if (product.stock <= 0) {
      return { ok: false, msg: `${product.name} is currently out of stock.` };
    }

    let exceeded = false;
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.productId === product.id);
      if (idx >= 0) {
        const existing = prev[idx];
        const nextQty = existing.quantity + 1;
        if (nextQty > product.stock) {
          exceeded = true;
          return prev;
        }
        const updated = [...prev];
        updated[idx] = {
          ...existing,
          quantity: Math.round(nextQty * 1000) / 1000,
          lineTotal: Math.round(nextQty * existing.unitPrice * 100) / 100,
        };
        return updated;
      }

      const initialQty = product.stock < 1 ? product.stock : 1;
      const newItem: CartItem = {
        productId: product.id,
        name: product.name,
        barcode: product.primaryBarcode,
        unitPrice: product.sellingPrice,
        purchasePrice: product.purchasePrice,
        quantity: initialQty,
        unit: product.unit,
        allowDecimalQty: product.allowDecimalQty,
        availableStock: product.stock,
        taxRate: product.taxRate,
        lineTotal: Math.round(initialQty * product.sellingPrice * 100) / 100,
        imageUrl: product.imageUrl,
      };
      return [newItem, ...prev];
    });

    if (exceeded) {
      return {
        ok: false,
        msg: `Insufficient stock for ${product.name} (Max: ${product.stock} ${product.unit})`,
      };
    }

    return {
      ok: true,
      msg: `Added ${product.name} · ${formatCurrency(product.sellingPrice)}`,
    };
  };

  const handleBarcodeLookup = (rawCode: string): { found: boolean; product?: Product; message: string } => {
    const clean = rawCode.trim();
    const matched = activeProducts.find(
      (p) =>
        p.primaryBarcode === clean ||
        p.sku.toLowerCase() === clean.toLowerCase() ||
        p.barcodes.includes(clean)
    );

    if (!matched) {
      setScanBanner({
        type: 'err',
        text: `Unregistered barcode "${clean}". Register it in Inventory to bill.`,
      });
      return { found: false, message: `Unregistered barcode: ${clean}` };
    }

    const res = addProductToCart(matched);
    setScanBanner({ type: res.ok ? 'ok' : 'err', text: res.msg });
    return { found: res.ok, product: matched, message: res.msg };
  };

  const handleManualBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!barcodeInput.trim()) return;
    handleBarcodeLookup(barcodeInput);
    setBarcodeInput('');
  };

  const updateCartQuantity = (productId: string, nextQty: number) => {
    setCart((prev) =>
      prev.map((item) =>
        item.productId === productId
          ? {
              ...item,
              quantity: nextQty,
              lineTotal: Math.round(nextQty * item.unitPrice * 100) / 100,
            }
          : item
      )
    );
  };

  const removeCartItem = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.productId !== productId));
  };

  const handleAddManualLineItem = (e: React.FormEvent) => {
    e.preventDefault();
    const price = Number(manualPrice);
    if (!manualName.trim() || !Number.isFinite(price) || price <= 0) return;
    const customId = sanitizeId(`custom_${Date.now()}`);
    setCart((prev) => [
      {
        productId: customId,
        name: manualName.trim(),
        barcode: 'MANUAL',
        unitPrice: price,
        purchasePrice: price * 0.8,
        quantity: 1,
        unit: manualUnit,
        allowDecimalQty: manualUnit === 'kg' || manualUnit === 'L',
        availableStock: 999,
        taxRate: shop.defaultGstRate || 0,
        lineTotal: price,
      },
      ...prev,
    ]);
    setManualName('');
    setManualPrice('');
    setManualItemModal(false);
  };

  // Automatic Bill Calculator
  const totals = useMemo(() => {
    const subtotal = cart.reduce((sum, item) => sum + item.lineTotal, 0);
    const taxAmount = applyTax
      ? cart.reduce((sum, item) => {
          const rate = item.taxRate > 0 ? item.taxRate : shop.defaultGstRate || 0;
          return sum + (item.lineTotal * rate) / 100;
        }, 0)
      : 0;
    const rawDisc = Number(discountValue) || 0;
    const discountAmount =
      discountMode === 'percent'
        ? Math.min(subtotal, (subtotal * Math.max(0, Math.min(100, rawDisc))) / 100)
        : Math.min(subtotal, Math.max(0, rawDisc));

    const grandTotal = Math.max(0, Math.round((subtotal + taxAmount - discountAmount) * 100) / 100);
    const totalCost = cart.reduce((sum, item) => sum + item.purchasePrice * item.quantity, 0);
    const estimatedProfit = Math.round((grandTotal - taxAmount - totalCost) * 100) / 100;

    return {
      subtotal: Math.round(subtotal * 100) / 100,
      taxAmount: Math.round(taxAmount * 100) / 100,
      discountAmount: Math.round(discountAmount * 100) / 100,
      grandTotal,
      estimatedProfit,
    };
  }, [cart, applyTax, shop.defaultGstRate, discountMode, discountValue]);

  const nextInvoiceNumber = useMemo(() => {
    const prefix = shop.invoicePrefix || 'MKN';
    const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, '');
    const seq = String(transactions.length + 1).padStart(4, '0');
    return `${prefix}-${stamp}-${seq}`;
  }, [shop.invoicePrefix, transactions.length]);

  const handleConfirmPayment = async (details: {
    paymentMethod: PaymentMethod;
    paymentStatus: PaymentStatus;
    cashReceived?: number;
    changeReturned?: number;
    upiReference?: string;
  }) => {
    setSubmittingPayment(true);
    try {
      const clientTxId = sanitizeId(`tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
      const txDraft: Omit<Transaction, 'createdAt' | 'updatedAt'> = {
        id: clientTxId,
        invoiceNumber: nextInvoiceNumber,
        shopId: shop.id,
        cashierUid: user.uid,
        cashierName: user.displayName,
        items: cart
          .filter((i) => !i.productId.startsWith('custom_'))
          .map((i) => ({
            productId: i.productId,
            name: i.name,
            barcode: i.barcode,
            unitPrice: i.unitPrice,
            purchasePrice: i.purchasePrice,
            quantity: i.quantity,
            unit: i.unit,
            taxRate: i.taxRate,
            lineTotal: i.lineTotal,
          })),
        subtotal: totals.subtotal,
        taxAmount: totals.taxAmount,
        discountAmount: totals.discountAmount,
        grandTotal: totals.grandTotal,
        estimatedProfit: totals.estimatedProfit,
        paymentMethod: details.paymentMethod,
        paymentStatus: details.paymentStatus,
        cashReceived: details.cashReceived,
        changeReturned: details.changeReturned,
        upiReference: details.upiReference,
        clientTxId,
        syncedFromOffline: !isOnline,
        offlineTimestamp: !isOnline ? new Date().toISOString() : undefined,
      };

      // Include custom manual items in receipt snapshot
      const allItems = cart.map((i) => ({
        productId: i.productId,
        name: i.name,
        barcode: i.barcode,
        unitPrice: i.unitPrice,
        purchasePrice: i.purchasePrice,
        quantity: i.quantity,
        unit: i.unit,
        taxRate: i.taxRate,
        lineTotal: i.lineTotal,
      }));
      txDraft.items = allItems;

      const savedTx = await onCompleteSale(txDraft);
      setPaymentOpen(false);
      setCompletedReceipt(savedTx);
      setCart([]);
      setDiscountValue(shop.defaultDiscountPercent > 0 ? String(shop.defaultDiscountPercent) : '0');
    } finally {
      setSubmittingPayment(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Counter Action Bar & Daily Sales KPI Strip */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-stretch">
        <div className="xl:col-span-8 bg-white border border-[#E2E8E1] rounded-xl p-3.5 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0B5D3B] hover:bg-[#08472D] text-white text-sm font-semibold transition-colors cursor-pointer shrink-0"
          >
            <Camera className="w-4 h-4" />
            Scan Barcode
          </button>

          <form onSubmit={handleManualBarcodeSubmit} className="flex-1 flex items-center gap-2">
            <div className="relative flex-1">
              <Barcode className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                placeholder="Enter / USB-scan barcode..."
                className="w-full pl-9 pr-3 py-2 text-sm font-mono bg-[#F8FAF7] border border-[#DCE5DC] rounded-lg focus:outline-none focus:border-[#0B5D3B]"
              />
            </div>
            <button
              type="submit"
              className="px-3.5 py-2 rounded-lg bg-[#EFF4EE] hover:bg-[#DCE7DC] text-[#0B5D3B] text-xs font-semibold cursor-pointer shrink-0"
            >
              Add Code
            </button>
          </form>

          {(user.role !== 'staff' || user.permissions.canManageInventory) && (
            <button
              type="button"
              onClick={() => setManualItemModal(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[#DCE5DC] text-xs font-semibold text-[#112218] hover:bg-[#F8FAF7] cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Quick Item
            </button>
          )}
        </div>

        <div className="xl:col-span-4 bg-white border border-[#E2E8E1] rounded-xl px-4 py-3 flex items-center justify-between gap-4">
          <div>
            <div className="text-xs text-[#4A5D50]">Today&apos;s Sales</div>
            <div className="text-xl font-display font-bold text-[#0B5D3B] tabular-nums">
              {formatCurrency(dailyStats.revenue)}
              <span className="ml-2 text-xs font-sans font-normal text-[#4A5D50]">
                · {dailyStats.count} bills
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenTransactionsHistory}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#F8FAF7] border border-[#DCE5DC] text-xs font-semibold text-[#112218] hover:border-[#0B5D3B] cursor-pointer whitespace-nowrap"
          >
            <Clock className="w-3.5 h-3.5 text-[#B68D2C]" />
            Recent Bills
          </button>
        </div>
      </div>

      {/* Scan feedback banner */}
      {scanBanner && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg border text-xs ${
            scanBanner.type === 'ok'
              ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
              : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
          }`}
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{scanBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setScanBanner(null)}
            className="text-xs underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Split Workspace: Product Catalog (Left) + Active Billing Cart (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Product Selection & Search */}
        <div className="lg:col-span-7 xl:col-span-8 bg-white border border-[#E2E8E1] rounded-xl p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search products by name, SKU, or barcode..."
                className="w-full pl-9 pr-3 py-2.5 text-sm bg-[#F8FAF7] border border-[#DCE5DC] rounded-lg focus:outline-none focus:border-[#0B5D3B]"
              />
            </div>
            <div className="text-xs text-[#4A5D50] tabular-nums shrink-0">
              {filteredProducts.length} products available
            </div>
          </div>

          {/* Category Filter Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  selectedCategory === cat
                    ? 'bg-[#0B5D3B] text-white'
                    : 'bg-[#F8FAF7] text-[#4A5D50] border border-[#E2E8E1] hover:text-[#112218]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Product Grid */}
          {filteredProducts.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-sm font-medium text-[#112218]">No matching products found</p>
              <p className="text-xs text-[#4A5D50]">
                Try a different keyword or register a new item in Inventory.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
              {filteredProducts.map((product) => {
                const inCart = cart.find((c) => c.productId === product.id);
                const outOfStock = product.stock <= 0;
                const lowStock = !outOfStock && product.stock <= product.minStockAlert;

                return (
                  <button
                    key={product.id}
                    type="button"
                    disabled={outOfStock}
                    onClick={() => {
                      const res = addProductToCart(product);
                      if (!res.ok) setScanBanner({ type: 'err', text: res.msg });
                    }}
                    className={`text-left p-3 rounded-xl border transition-colors flex items-center gap-3 cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed ${
                      inCart
                        ? 'bg-[#EDF5F0] border-[#0B5D3B]'
                        : 'bg-white border-[#E2E8E1] hover:border-[#0B5D3B]/60 hover:bg-[#F8FAF7]'
                    }`}
                  >
                    <ProductVisual
                      name={product.name}
                      category={product.category}
                      imageUrl={product.imageUrl}
                      sizeClass="w-14 h-14"
                    />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="text-sm font-semibold text-[#112218] truncate">
                        {product.name}
                      </div>
                      <div className="text-xs text-[#4A5D50] truncate">
                        {product.category}
                        <span className="mx-1" aria-hidden="true">·</span>
                        <span className="font-mono">{product.primaryBarcode}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-sm font-mono font-bold text-[#0B5D3B] tabular-nums">
                          {formatCurrency(product.sellingPrice)}/{product.unit}
                        </span>
                        <span
                          className={`text-[11px] font-medium tabular-nums ${
                            outOfStock
                              ? 'text-[#B91C1C]'
                              : lowStock
                              ? 'text-[#B45309]'
                              : 'text-[#4A5D50]'
                          }`}
                        >
                          {outOfStock
                            ? 'Out of stock'
                            : `${product.stock} ${product.unit}${inCart ? ` (${inCart.quantity} in bill)` : ''}`}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Compact Recent Transactions Strip */}
          {transactions.length > 0 && (
            <div className="pt-4 border-t border-[#E2E8E1] space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-[#4A5D50]">Recent Counter Bills</h3>
                <button
                  type="button"
                  onClick={onOpenTransactionsHistory}
                  className="text-xs font-semibold text-[#0B5D3B] hover:underline cursor-pointer"
                >
                  View All
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {transactions.slice(0, 3).map((tx) => (
                  <button
                    key={tx.id}
                    type="button"
                    onClick={() => setCompletedReceipt(tx)}
                    className="p-2.5 rounded-lg bg-[#F8FAF7] border border-[#E2E8E1] hover:border-[#0B5D3B] text-left cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-xs font-mono font-semibold text-[#112218]">
                      <span>{tx.invoiceNumber}</span>
                      <span className="text-[#0B5D3B] tabular-nums">
                        {formatCurrency(tx.grandTotal)}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#4A5D50] mt-0.5 truncate">
                      {tx.paymentMethod.toUpperCase()} · {formatTxDate(tx)}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Current Bill & Mandatory Quantity Controls */}
        <div className="lg:col-span-5 xl:col-span-4 bg-white border border-[#E2E8E1] rounded-xl p-4 space-y-4 lg:sticky lg:top-20">
          <div className="flex items-center justify-between pb-3 border-b border-[#E2E8E1]">
            <div className="flex items-center gap-2">
              <ShoppingCart className="w-5 h-5 text-[#0B5D3B]" />
              <div>
                <h2 className="text-base font-display font-bold text-[#112218]">Current Bill</h2>
                <p className="text-[11px] font-mono text-[#4A5D50]">{nextInvoiceNumber}</p>
              </div>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => setCart([])}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#B91C1C] hover:underline cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear
              </button>
            )}
          </div>

          {cart.length === 0 ? (
            <div className="py-10 text-center space-y-2.5">
              <Receipt className="w-9 h-9 text-[#CBD5CB] mx-auto" />
              <p className="text-sm font-medium text-[#112218]">Bill is empty</p>
              <p className="text-xs text-[#4A5D50] max-w-xs mx-auto">
                Scan a product barcode or tap any grocery item to display live + / − quantity
                controls and automatic totals.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-0.5">
              {cart.map((item) => (
                <QuantityStepper
                  key={item.productId}
                  item={item}
                  onUpdateQuantity={updateCartQuantity}
                  onRemoveItem={removeCartItem}
                />
              ))}
            </div>
          )}

          {/* Automatic Bill Calculator */}
          <div className="pt-3 border-t border-[#E2E8E1] space-y-3">
            {/* Discount & Tax controls */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[#4A5D50] font-medium">Discount</span>
                  {user.permissions.canApplyDiscount && (
                    <button
                      type="button"
                      onClick={() =>
                        setDiscountMode((m) => (m === 'flat' ? 'percent' : 'flat'))
                      }
                      className="text-[11px] font-mono text-[#0B5D3B] underline cursor-pointer"
                    >
                      {discountMode === 'flat' ? 'Switch to %' : 'Switch to ₹'}
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  disabled={!user.permissions.canApplyDiscount && user.role === 'staff'}
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  className="w-full px-2.5 py-1.5 font-mono text-sm bg-[#F8FAF7] border border-[#DCE5DC] rounded-lg focus:outline-none focus:border-[#0B5D3B] disabled:opacity-60 tabular-nums"
                  placeholder={discountMode === 'flat' ? '₹ 0' : '0 %'}
                />
              </div>

              <div className="space-y-1">
                <span className="text-[#4A5D50] font-medium block">GST Calculation</span>
                <button
                  type="button"
                  onClick={() => setApplyTax((t) => !t)}
                  className={`w-full py-1.5 px-2.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                    applyTax
                      ? 'bg-[#EDF5F0] border-[#0B5D3B] text-[#0B5D3B]'
                      : 'bg-[#F8FAF7] border-[#DCE5DC] text-[#4A5D50]'
                  }`}
                >
                  GST: {applyTax ? 'Included' : 'Exempt'}
                </button>
              </div>
            </div>

            {/* Summary lines */}
            <div className="space-y-1.5 text-sm tabular-nums pt-1">
              <div className="flex justify-between text-[#4A5D50]">
                <span>Subtotal ({cart.length} items)</span>
                <span className="font-mono">{formatCurrency(totals.subtotal)}</span>
              </div>
              <div className="flex justify-between text-[#4A5D50]">
                <span>Applicable Tax</span>
                <span className="font-mono">{formatCurrency(totals.taxAmount)}</span>
              </div>
              <div className="flex justify-between text-[#0B5D3B]">
                <span>Discount</span>
                <span className="font-mono">-{formatCurrency(totals.discountAmount)}</span>
              </div>
              <div className="flex justify-between items-baseline pt-2 border-t border-[#E2E8E1]">
                <span className="text-base font-display font-bold text-[#112218]">Final Total</span>
                <span className="text-2xl font-display font-bold text-[#0B5D3B] font-mono">
                  {formatCurrency(totals.grandTotal)}
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={cart.length === 0}
              onClick={() => setPaymentOpen(true)}
              className="w-full flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl bg-[#0B5D3B] hover:bg-[#08472D] disabled:opacity-45 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              <CreditCard className="w-4 h-4" />
              Proceed to Payment · {formatCurrency(totals.grandTotal)}
            </button>
          </div>
        </div>
      </div>

      {/* Modals */}
      <BarcodeScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScanCode={handleBarcodeLookup}
        canRegisterProduct={user.role !== 'staff' || user.permissions.canManageInventory}
        onRequestRegisterBarcode={onQuickAddProduct}
      />

      <PaymentModal
        isOpen={paymentOpen}
        onClose={() => setPaymentOpen(false)}
        shop={shop}
        grandTotal={totals.grandTotal}
        invoiceNumber={nextInvoiceNumber}
        isOnline={isOnline}
        submitting={submittingPayment}
        onConfirmPayment={handleConfirmPayment}
      />

      {completedReceipt && (
        <ReceiptView
          transaction={completedReceipt}
          shop={shop}
          onClose={() => setCompletedReceipt(null)}
          onNewBill={() => setCompletedReceipt(null)}
        />
      )}

      {/* Quick Manual Line Item Modal */}
      {manualItemModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleAddManualLineItem}
            className="bg-white border border-[#E2E8E1] rounded-xl max-w-sm w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-display font-bold text-[#112218]">
                Add Manual Item to Bill
              </h3>
              <button
                type="button"
                onClick={() => setManualItemModal(false)}
                className="p-1 text-[#4A5D50] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#112218] mb-1">Item Name</label>
                <input
                  type="text"
                  required
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  placeholder="e.g. Loose Dry Coconut"
                  className="w-full px-3 py-2 text-sm border border-[#CBD5CB] rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-[#112218] mb-1">Price (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={manualPrice}
                    onChange={(e) => setManualPrice(e.target.value)}
                    placeholder="50"
                    className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5CB] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#112218] mb-1">Unit</label>
                  <select
                    value={manualUnit}
                    onChange={(e) => setManualUnit(e.target.value as ProductUnit)}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5CB] rounded-lg bg-white"
                  >
                    <option value="pcs">pcs</option>
                    <option value="pack">pack</option>
                    <option value="kg">kg</option>
                    <option value="g">g</option>
                    <option value="L">L</option>
                    <option value="ml">ml</option>
                  </select>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setManualItemModal(false)}
                className="px-3.5 py-2 text-xs font-medium border border-[#CBD5CB] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold bg-[#0B5D3B] text-white rounded-lg cursor-pointer"
              >
                Add to Current Bill
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
