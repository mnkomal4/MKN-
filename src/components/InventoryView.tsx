import React, { useEffect, useMemo, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import {
  Package,
  Plus,
  Search,
  Upload,
  Download,
  Edit3,
  Trash2,
  ArrowUpDown,
  AlertTriangle,
  Barcode,
  X,
  CheckCircle2,
  Printer,
} from 'lucide-react';
import type {
  BarcodeMapping,
  Product,
  ProductUnit,
  Shop,
  StockMovement,
  UserAccount,
} from '../types/store';
import { formatCurrency, sanitizeId } from '../lib/firebase';
import { ProductVisual } from './MknLogo';
import {
  exportProductsToExcel,
  parseImportedProductsFile,
  type ParsedProductImportRow,
} from '../lib/exportUtils';

interface InventoryViewProps {
  shop: Shop;
  user: UserAccount;
  products: Product[];
  barcodes: BarcodeMapping[];
  stockMovements: StockMovement[];
  prefillBarcode?: string | null;
  onClearPrefillBarcode?: () => void;
  onSaveProduct: (
    product: Omit<Product, 'createdAt' | 'updatedAt'>,
    isNew: boolean
  ) => Promise<void>;
  onDeleteProduct: (product: Product) => Promise<void>;
  onRecordStockMovement: (params: {
    product: Product;
    type: 'purchase' | 'adjustment' | 'return' | 'expired';
    quantityDelta: number;
    unitCost?: number;
    supplierName?: string;
    supplierInvoice?: string;
    notes?: string;
  }) => Promise<void>;
  onBulkImport: (rows: ParsedProductImportRow[]) => Promise<{ imported: number; skippedDuplicates: number }>;
}

const STUDIO_IMAGES = [
  { label: 'Basmati Rice', url: '/src/assets/images/prod_basmati_rice_1797163855101.jpg' },
  { label: 'Crystal Sugar', url: '/src/assets/images/prod_refined_sugar_1797163856750.jpg' },
  { label: 'Tea & Spices', url: '/src/assets/images/prod_tea_spices_1797163856776.jpg' },
  { label: 'Cooking Oil', url: '/src/assets/images/prod_mustard_oil_1797163856870.jpg' },
  { label: 'Wheat Biscuits', url: '/src/assets/images/prod_biscuits_snacks_1797163856774.jpg' },
];

const BarcodePreviewSvg: React.FC<{ value: string }> = ({ value }) => {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!svgRef.current || !value.trim()) return;
    try {
      JsBarcode(svgRef.current, value.trim(), {
        format: 'CODE128',
        width: 1.6,
        height: 44,
        displayValue: true,
        fontSize: 11,
        margin: 4,
      });
    } catch {
      // Invalid char for barcode
    }
  }, [value]);

  return <svg ref={svgRef} className="max-w-full" />;
};

export const InventoryView: React.FC<InventoryViewProps> = ({
  shop,
  user,
  products,
  stockMovements,
  prefillBarcode,
  onClearPrefillBarcode,
  onSaveProduct,
  onDeleteProduct,
  onRecordStockMovement,
  onBulkImport,
}) => {
  const [activeTab, setActiveTab] = useState<'catalog' | 'movements'>('catalog');
  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out' | 'expiring'>('all');
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [restockTarget, setRestockTarget] = useState<Product | null>(null);
  const [barcodeLabelProduct, setBarcodeLabelProduct] = useState<Product | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Product Form State
  const [formName, setFormName] = useState('');
  const [formSku, setFormSku] = useState('');
  const [formPrimaryBarcode, setFormPrimaryBarcode] = useState('');
  const [formExtraBarcodes, setFormExtraBarcodes] = useState('');
  const [formCategory, setFormCategory] = useState('Grains & Pulses');
  const [formPurchasePrice, setFormPurchasePrice] = useState('0');
  const [formSellingPrice, setFormSellingPrice] = useState('0');
  const [formTaxRate, setFormTaxRate] = useState('0');
  const [formStock, setFormStock] = useState('0');
  const [formMinAlert, setFormMinAlert] = useState('10');
  const [formUnit, setFormUnit] = useState<ProductUnit>('pcs');
  const [formDecimal, setFormDecimal] = useState(false);
  const [formSupplier, setFormSupplier] = useState('');
  const [formExpiry, setFormExpiry] = useState('');
  const [formImageUrl, setFormImageUrl] = useState('');
  const [formActive, setFormActive] = useState(true);
  const [savingProduct, setSavingProduct] = useState(false);

  // Restock / Movement Form State
  const [moveType, setMoveType] = useState<'purchase' | 'adjustment' | 'return' | 'expired'>(
    'purchase'
  );
  const [moveQty, setMoveQty] = useState('10');
  const [moveUnitCost, setMoveUnitCost] = useState('');
  const [moveSupplier, setMoveSupplier] = useState('');
  const [moveInvoice, setMoveInvoice] = useState('');
  const [moveNotes, setMoveNotes] = useState('');
  const [savingMove, setSavingMove] = useState(false);

  const canManage = user.role !== 'staff' || user.permissions.canManageInventory;
  const canEditPrices = user.role !== 'staff' || user.permissions.canModifyPrices;

  const openNewProductModal = (barcodeOverride?: string) => {
    setEditingProduct(null);
    setFormName('');
    setFormSku(`MKN-${Date.now().toString().slice(-5)}`);
    const genCode = barcodeOverride || `8901058${Math.floor(100000 + Math.random() * 899999)}`;
    setFormPrimaryBarcode(genCode);
    setFormExtraBarcodes('');
    setFormCategory('Essentials');
    setFormPurchasePrice('');
    setFormSellingPrice('');
    setFormTaxRate('0');
    setFormStock('25');
    setFormMinAlert('5');
    setFormUnit('pcs');
    setFormDecimal(false);
    setFormSupplier('');
    setFormExpiry('');
    setFormImageUrl('');
    setFormActive(true);
    setProductModalOpen(true);
  };

  useEffect(() => {
    if (prefillBarcode) {
      openNewProductModal(prefillBarcode);
      onClearPrefillBarcode?.();
    }
  }, [prefillBarcode]);

  const openEditProductModal = (p: Product) => {
    setEditingProduct(p);
    setFormName(p.name);
    setFormSku(p.sku);
    setFormPrimaryBarcode(p.primaryBarcode);
    setFormExtraBarcodes(p.barcodes.filter((b) => b !== p.primaryBarcode).join(', '));
    setFormCategory(p.category);
    setFormPurchasePrice(String(p.purchasePrice));
    setFormSellingPrice(String(p.sellingPrice));
    setFormTaxRate(String(p.taxRate));
    setFormStock(String(p.stock));
    setFormMinAlert(String(p.minStockAlert));
    setFormUnit(p.unit);
    setFormDecimal(p.allowDecimalQty);
    setFormSupplier(p.supplierName || '');
    setFormExpiry(p.expiryDate || '');
    setFormImageUrl(p.imageUrl || '');
    setFormActive(p.active);
    setProductModalOpen(true);
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProduct(true);
    setStatusMessage(null);
    try {
      const extras = formExtraBarcodes
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const barcodesList = Array.from(new Set([formPrimaryBarcode.trim(), ...extras])).slice(0, 10);

      const prodId = editingProduct
        ? editingProduct.id
        : sanitizeId(`prod_${formName.toLowerCase().replace(/\s+/g, '-')}_${Date.now().toString().slice(-4)}`);

      await onSaveProduct(
        {
          id: prodId,
          shopId: shop.id,
          name: formName.trim(),
          sku: formSku.trim(),
          primaryBarcode: formPrimaryBarcode.trim(),
          barcodes: barcodesList,
          category: formCategory.trim(),
          purchasePrice: Math.max(0, Number(formPurchasePrice) || 0),
          sellingPrice: Math.max(0, Number(formSellingPrice) || 0),
          taxRate: Math.min(28, Math.max(0, Number(formTaxRate) || 0)),
          stock: Math.max(0, Number(formStock) || 0),
          minStockAlert: Math.max(0, Number(formMinAlert) || 0),
          unit: formUnit,
          allowDecimalQty: formDecimal,
          imageUrl: formImageUrl.trim() || undefined,
          supplierName: formSupplier.trim() || undefined,
          expiryDate: formExpiry.trim() || undefined,
          active: formActive,
        },
        !editingProduct
      );
      setProductModalOpen(false);
      setStatusMessage({
        type: 'ok',
        text: editingProduct
          ? `Updated ${formName.trim()} (new prices take effect immediately on future bills).`
          : `Registered ${formName.trim()} and linked barcodes.`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save product.',
      });
    } finally {
      setSavingProduct(false);
    }
  };

  const handleRestockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockTarget) return;
    const rawQty = Number(moveQty) || 0;
    const delta = moveType === 'expired' ? -Math.abs(rawQty) : rawQty;
    setSavingMove(true);
    try {
      await onRecordStockMovement({
        product: restockTarget,
        type: moveType,
        quantityDelta: delta,
        unitCost: moveUnitCost ? Number(moveUnitCost) : undefined,
        supplierName: moveSupplier || undefined,
        supplierInvoice: moveInvoice || undefined,
        notes: moveNotes || undefined,
      });
      setRestockTarget(null);
      setMoveNotes('');
      setMoveInvoice('');
      setStatusMessage({
        type: 'ok',
        text: `Updated stock for ${restockTarget.name}.`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Stock update failed.',
      });
    } finally {
      setSavingMove(false);
    }
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await parseImportedProductsFile(file);
      if (parsed.length === 0) {
        setStatusMessage({ type: 'err', text: 'No valid product rows found in the uploaded file.' });
        return;
      }
      const res = await onBulkImport(parsed);
      setStatusMessage({
        type: 'ok',
        text: `Imported ${res.imported} products (${res.skippedDuplicates} duplicate barcodes skipped).`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Bulk import failed.',
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const metrics = useMemo(() => {
    const now = Date.now();
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    return {
      total: products.length,
      low: products.filter((p) => p.stock > 0 && p.stock <= p.minStockAlert).length,
      out: products.filter((p) => p.stock <= 0).length,
      expiring: products.filter((p) => {
        if (!p.expiryDate) return false;
        const diff = new Date(p.expiryDate).getTime() - now;
        return diff <= thirtyDaysMs;
      }).length,
    };
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = Date.now();
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;

    return products.filter((p) => {
      if (stockFilter === 'low' && !(p.stock > 0 && p.stock <= p.minStockAlert)) return false;
      if (stockFilter === 'out' && p.stock > 0) return false;
      if (stockFilter === 'expiring') {
        if (!p.expiryDate) return false;
        if (new Date(p.expiryDate).getTime() - now > thirtyDaysMs) return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.primaryBarcode.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, search, stockFilter]);

  return (
    <div className="space-y-4">
      {/* Header + Action Buttons */}
      <div className="bg-white border border-[#E2E8E1] rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-display font-bold text-[#112218]">
            Inventory & Permanent Barcode Database
          </h1>
          <p className="text-xs text-[#4A5D50]">
            Manage stock levels, supplier purchases, expiry dates, and multi-barcode SKUs.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleFileImport}
            className="hidden"
          />
          {canManage && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#DCE5DC] text-xs font-semibold text-[#112218] hover:bg-[#F8FAF7] cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Import Excel/CSV
            </button>
          )}
          <button
            type="button"
            onClick={() => exportProductsToExcel(products, shop.name)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#DCE5DC] text-xs font-semibold text-[#112218] hover:bg-[#F8FAF7] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => openNewProductModal()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B5D3B] hover:bg-[#08472D] text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Product
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-[#E2E8E1] rounded-xl p-4">
          <div className="text-xs text-[#4A5D50]">Total Products</div>
          <div className="text-2xl font-display font-bold text-[#112218] tabular-nums mt-1">
            {metrics.total}
          </div>
        </div>
        <div className="bg-white border border-[#E2E8E1] rounded-xl p-4">
          <div className="text-xs text-[#4A5D50]">Low Stock Alerts</div>
          <div className="text-2xl font-display font-bold text-[#B45309] tabular-nums mt-1">
            {metrics.low}
          </div>
        </div>
        <div className="bg-white border border-[#E2E8E1] rounded-xl p-4">
          <div className="text-xs text-[#4A5D50]">Out of Stock</div>
          <div className="text-2xl font-display font-bold text-[#B91C1C] tabular-nums mt-1">
            {metrics.out}
          </div>
        </div>
        <div className="bg-white border border-[#E2E8E1] rounded-xl p-4">
          <div className="text-xs text-[#4A5D50]">Expiring ≤ 30 Days</div>
          <div className="text-2xl font-display font-bold text-[#B68D2C] tabular-nums mt-1">
            {metrics.expiring}
          </div>
        </div>
      </div>

      {statusMessage && (
        <div
          className={`flex items-center justify-between gap-2 px-4 py-2.5 rounded-lg border text-xs ${
            statusMessage.type === 'ok'
              ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
              : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
          }`}
        >
          <div className="flex items-center gap-2">
            {statusMessage.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{statusMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Segmented View Switch */}
      <div className="flex items-center gap-1 p-1 bg-[#EFF4EE] rounded-lg border border-[#DCE5DC] w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('catalog')}
          className={`px-4 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
            activeTab === 'catalog' ? 'bg-white text-[#0B5D3B]' : 'text-[#4A5D50]'
          }`}
        >
          Product Catalog ({products.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('movements')}
          className={`px-4 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
            activeTab === 'movements' ? 'bg-white text-[#0B5D3B]' : 'text-[#4A5D50]'
          }`}
        >
          Stock Movement History ({stockMovements.length})
        </button>
      </div>

      {activeTab === 'catalog' ? (
        <div className="bg-white border border-[#E2E8E1] rounded-xl p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by product name, barcode, SKU, or category..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-[#F8FAF7] border border-[#DCE5DC] rounded-lg focus:outline-none focus:border-[#0B5D3B]"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#EFF4EE] rounded-lg border border-[#DCE5DC]">
              {[
                { id: 'all', label: 'All' },
                { id: 'low', label: 'Low Stock' },
                { id: 'out', label: 'Out of Stock' },
                { id: 'expiring', label: 'Expiring' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStockFilter(f.id as typeof stockFilter)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                    stockFilter === f.id ? 'bg-white text-[#0B5D3B] font-semibold' : 'text-[#4A5D50]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E2E8E1] text-[#4A5D50]">
                  <th className="py-2.5 px-3 font-semibold">Product</th>
                  <th className="py-2.5 px-3 font-semibold">Primary Barcode</th>
                  <th className="py-2.5 px-3 font-semibold">Category</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Purchase</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Selling</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Stock</th>
                  <th className="py-2.5 px-3 font-semibold">Expiry</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F1] tabular-nums">
                {filtered.map((p) => {
                  const isOut = p.stock <= 0;
                  const isLow = !isOut && p.stock <= p.minStockAlert;
                  return (
                    <tr key={p.id} className="hover:bg-[#F8FAF7]">
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2.5">
                          <ProductVisual
                            name={p.name}
                            category={p.category}
                            imageUrl={p.imageUrl}
                            sizeClass="w-9 h-9"
                          />
                          <div>
                            <div className="font-semibold text-[#112218]">{p.name}</div>
                            <div className="text-[11px] text-[#4A5D50] font-mono">
                              {p.sku} · {p.active ? 'Active' : 'Disabled'}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[#112218]">
                        <div>{p.primaryBarcode}</div>
                        {p.barcodes.length > 1 && (
                          <div className="text-[10px] text-[#4A5D50]">
                            +{p.barcodes.length - 1} linked
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-[#4A5D50]">{p.category}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-[#4A5D50]">
                        {formatCurrency(p.purchasePrice)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-[#0B5D3B]">
                        {formatCurrency(p.sellingPrice)}/{p.unit}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <span
                          className={`font-mono font-semibold ${
                            isOut
                              ? 'text-[#B91C1C]'
                              : isLow
                              ? 'text-[#B45309]'
                              : 'text-[#112218]'
                          }`}
                        >
                          {p.stock} {p.unit}
                        </span>
                        {(isOut || isLow) && (
                          <div className="text-[10px] text-[#B45309]">
                            {isOut ? 'Out of Stock' : `Min ${p.minStockAlert}`}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[#4A5D50]">
                        {p.expiryDate || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => setBarcodeLabelProduct(p)}
                          title="Generate & Print Barcode"
                          className="p-1.5 rounded border border-[#DCE5DC] text-[#4A5D50] hover:text-[#0B5D3B] cursor-pointer"
                        >
                          <Barcode className="w-3.5 h-3.5" />
                        </button>
                        {canManage && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setRestockTarget(p);
                                setMoveType('purchase');
                                setMoveQty('10');
                                setMoveUnitCost(String(p.purchasePrice));
                                setMoveSupplier(p.supplierName || '');
                              }}
                              title="Purchase / Adjust Stock"
                              className="p-1.5 rounded border border-[#DCE5DC] text-[#0B5D3B] hover:bg-[#EDF5F0] cursor-pointer"
                            >
                              <ArrowUpDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditProductModal(p)}
                              title="Edit Product"
                              className="p-1.5 rounded border border-[#DCE5DC] text-[#112218] hover:bg-[#F8FAF7] cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        {user.role !== 'staff' && (
                          <button
                            type="button"
                            onClick={() => onDeleteProduct(p)}
                            title="Delete Product"
                            className="p-1.5 rounded border border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-[#E2E8E1] rounded-xl p-4 overflow-x-auto">
          {stockMovements.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Package className="w-8 h-8 text-[#CBD5CB] mx-auto" />
              <p className="text-sm font-medium text-[#112218]">No stock movements logged yet</p>
              <p className="text-xs text-[#4A5D50]">
                Sales deductions and supplier purchase entries appear here automatically.
              </p>
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E2E8E1] text-[#4A5D50]">
                  <th className="py-2.5 px-3 font-semibold">Product</th>
                  <th className="py-2.5 px-3 font-semibold">Type</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Delta</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Prev → New</th>
                  <th className="py-2.5 px-3 font-semibold">Supplier / Notes</th>
                  <th className="py-2.5 px-3 font-semibold">Staff</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F1] tabular-nums">
                {stockMovements.map((m) => (
                  <tr key={m.id}>
                    <td className="py-2.5 px-3 font-medium text-[#112218]">{m.productName}</td>
                    <td className="py-2.5 px-3 uppercase font-mono text-[11px]">{m.type}</td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono font-semibold ${
                        m.quantityDelta >= 0 ? 'text-[#0B5D3B]' : 'text-[#B91C1C]'
                      }`}
                    >
                      {m.quantityDelta >= 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[#4A5D50]">
                      {m.previousStock} → {m.newStock}
                    </td>
                    <td className="py-2.5 px-3 text-[#4A5D50]">
                      {m.supplierName ? `${m.supplierName} · ` : ''}
                      {m.notes || m.supplierInvoice || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-[#4A5D50]">{m.performedByName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Add / Edit Product Modal */}
      {productModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveForm}
            className="bg-white border border-[#E2E8E1] rounded-xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#E2E8E1]">
              <h2 className="text-base font-display font-bold text-[#112218]">
                {editingProduct ? `Edit Product · ${editingProduct.name}` : 'Register New Product'}
              </h2>
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                className="p-1.5 text-[#4A5D50] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#112218] mb-1">Product Name *</label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g. Royal Basmati Rice"
                    className="w-full px-3 py-2 border border-[#CBD5CB] rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#112218] mb-1">Category *</label>
                  <input
                    type="text"
                    required
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    placeholder="Grains & Pulses"
                    className="w-full px-3 py-2 border border-[#CBD5CB] rounded-lg text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-[#112218] mb-1">SKU Code *</label>
                  <input
                    type="text"
                    required
                    value={formSku}
                    onChange={(e) => setFormSku(e.target.value)}
                    className="w-full px-3 py-2 font-mono border border-[#CBD5CB] rounded-lg text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-[#112218] mb-1">
                    Primary Barcode *
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      required
                      value={formPrimaryBarcode}
                      onChange={(e) => setFormPrimaryBarcode(e.target.value)}
                      className="flex-1 px-3 py-2 font-mono border border-[#CBD5CB] rounded-lg text-sm"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setFormPrimaryBarcode(
                          `8901058${Math.floor(100000 + Math.random() * 899999)}`
                        )
                      }
                      className="px-3 py-2 rounded-lg bg-[#EFF4EE] text-[#0B5D3B] font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Generate
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#112218] mb-1">
                  Additional Linked Barcodes (comma-separated, up to 9 extra)
                </label>
                <input
                  type="text"
                  value={formExtraBarcodes}
                  onChange={(e) => setFormExtraBarcodes(e.target.value)}
                  placeholder="e.g. MKN-RICE-01, 8909999111222"
                  className="w-full px-3 py-2 font-mono border border-[#CBD5CB] rounded-lg text-sm"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-[#112218] mb-1">
                    Purchase Price (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    disabled={!canEditPrices}
                    value={formPurchasePrice}
                    onChange={(e) => setFormPurchasePrice(e.target.value)}
                    className="w-full px-3 py-2 font-mono border border-[#CBD5CB] rounded-lg text-sm disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#112218] mb-1">
                    Selling Price (₹) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    disabled={!canEditPrices}
                    value={formSellingPrice}
                    onChange={(e) => setFormSellingPrice(e.target.value)}
                    className="w-full px-3 py-2 font-mono border border-[#CBD5CB] rounded-lg text-sm disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#112218] mb-1">GST %</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="28"
                    value={formTaxRate}
                    onChange={(e) => setFormTaxRate(e.target.value)}
                    className="w-full px-3 py-2 font-mono border border-[#CBD5CB] rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#112218] mb-1">Unit</label>
                  <select
                    value={formUnit}
                    onChange={(e) => {
                      const next = e.target.value as ProductUnit;
                      setFormUnit(next);
                      if (next === 'kg' || next === 'L') setFormDecimal(true);
                    }}
                    className="w-full px-3 py-2 border border-[#CBD5CB] rounded-lg text-sm bg-white"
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

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-[#112218] mb-1">Stock Qty *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={formStock}
                    onChange={(e) => setFormStock(e.target.value)}
                    className="w-full px-3 py-2 font-mono border border-[#CBD5CB] rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#112218] mb-1">Min Alert</label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    value={formMinAlert}
                    onChange={(e) => setFormMinAlert(e.target.value)}
                    className="w-full px-3 py-2 font-mono border border-[#CBD5CB] rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#112218] mb-1">Supplier</label>
                  <input
                    type="text"
                    value={formSupplier}
                    onChange={(e) => setFormSupplier(e.target.value)}
                    placeholder="Supplier name"
                    className="w-full px-3 py-2 border border-[#CBD5CB] rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#112218] mb-1">Expiry Date</label>
                  <input
                    type="date"
                    value={formExpiry}
                    onChange={(e) => setFormExpiry(e.target.value)}
                    className="w-full px-3 py-2 font-mono border border-[#CBD5CB] rounded-lg text-sm"
                  />
                </div>
              </div>

              {/* Image Selector */}
              <div className="space-y-2">
                <label className="block font-semibold text-[#112218]">
                  Product Image (Choose Studio Preset or Enter URL)
                </label>
                <div className="flex items-center gap-2 flex-wrap">
                  {STUDIO_IMAGES.map((img) => (
                    <button
                      key={img.url}
                      type="button"
                      onClick={() => setFormImageUrl(img.url)}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer ${
                        formImageUrl === img.url
                          ? 'bg-[#EDF5F0] border-[#0B5D3B] text-[#0B5D3B]'
                          : 'bg-[#F8FAF7] border-[#DCE5DC] text-[#4A5D50]'
                      }`}
                    >
                      {img.label}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={formImageUrl}
                  onChange={(e) => setFormImageUrl(e.target.value)}
                  placeholder="Optional product image URL"
                  className="w-full px-3 py-2 border border-[#CBD5CB] rounded-lg text-xs font-mono"
                />
              </div>

              <div className="flex items-center gap-6 pt-1">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formDecimal}
                    onChange={(e) => setFormDecimal(e.target.checked)}
                    className="w-4 h-4 accent-[#0B5D3B]"
                  />
                  <span>Allow decimal quantities (e.g. 0.5 kg, 1.5 L)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formActive}
                    onChange={(e) => setFormActive(e.target.checked)}
                    className="w-4 h-4 accent-[#0B5D3B]"
                  />
                  <span>Active in billing counter</span>
                </label>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-[#E2E8E1] flex justify-end gap-2 bg-[#F8FAF7]">
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                className="px-4 py-2 text-xs font-medium border border-[#CBD5CB] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingProduct}
                className="px-5 py-2 text-xs font-semibold bg-[#0B5D3B] text-white rounded-lg cursor-pointer disabled:opacity-60"
              >
                {savingProduct ? 'Saving...' : editingProduct ? 'Update Product' : 'Save Product'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Restock / Purchase Entry Modal */}
      {restockTarget && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <form
            onSubmit={handleRestockSubmit}
            className="bg-white border border-[#E2E8E1] rounded-xl max-w-md w-full p-5 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-display font-bold text-[#112218]">
                Stock Update · {restockTarget.name}
              </h3>
              <button
                type="button"
                onClick={() => setRestockTarget(null)}
                className="p-1 text-[#4A5D50] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-lg bg-[#F8FAF7] border border-[#E2E8E1] flex justify-between">
              <span className="text-[#4A5D50]">Current Stock</span>
              <span className="font-mono font-bold text-[#0B5D3B]">
                {restockTarget.stock} {restockTarget.unit}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Movement Type</label>
                <select
                  value={moveType}
                  onChange={(e) => setMoveType(e.target.value as typeof moveType)}
                  className="w-full px-3 py-2 border border-[#CBD5CB] rounded-lg bg-white"
                >
                  <option value="purchase">Purchase Restock (+)</option>
                  <option value="return">Customer Return (+)</option>
                  <option value="adjustment">Manual Adjustment (+/-)</option>
                  <option value="expired">Expired / Damaged (−)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Quantity ({restockTarget.unit})</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={moveQty}
                  onChange={(e) => setMoveQty(e.target.value)}
                  className="w-full px-3 py-2 font-mono border border-[#CBD5CB] rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Unit Cost (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  value={moveUnitCost}
                  onChange={(e) => setMoveUnitCost(e.target.value)}
                  className="w-full px-3 py-2 font-mono border border-[#CBD5CB] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Supplier Invoice #</label>
                <input
                  type="text"
                  value={moveInvoice}
                  onChange={(e) => setMoveInvoice(e.target.value)}
                  placeholder="INV-4421"
                  className="w-full px-3 py-2 font-mono border border-[#CBD5CB] rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold mb-1">Supplier Name</label>
              <input
                type="text"
                value={moveSupplier}
                onChange={(e) => setMoveSupplier(e.target.value)}
                className="w-full px-3 py-2 border border-[#CBD5CB] rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold mb-1">Notes</label>
              <input
                type="text"
                value={moveNotes}
                onChange={(e) => setMoveNotes(e.target.value)}
                placeholder="Batch notes or expiry update"
                className="w-full px-3 py-2 border border-[#CBD5CB] rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRestockTarget(null)}
                className="px-4 py-2 border border-[#CBD5CB] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingMove}
                className="px-4 py-2 bg-[#0B5D3B] text-white font-semibold rounded-lg cursor-pointer"
              >
                {savingMove ? 'Updating...' : 'Apply Stock Entry'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Printable Barcode Sticker Modal */}
      {barcodeLabelProduct && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8E1] rounded-xl max-w-sm w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-display font-bold text-[#112218]">
                Generated Barcode Label
              </h3>
              <button
                type="button"
                onClick={() => setBarcodeLabelProduct(null)}
                className="p-1 text-[#4A5D50] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div
              id="printable-receipt"
              className="p-4 border border-dashed border-[#CBD5CB] rounded-lg text-center space-y-1.5 bg-white"
            >
              <div className="text-[10px] font-bold tracking-wider text-[#0B5D3B]">
                {shop.name}
              </div>
              <div className="text-sm font-semibold text-[#112218]">
                {barcodeLabelProduct.name}
              </div>
              <div className="flex justify-center py-1">
                <BarcodePreviewSvg value={barcodeLabelProduct.primaryBarcode} />
              </div>
              <div className="text-sm font-mono font-bold text-[#0B5D3B]">
                MRP {formatCurrency(barcodeLabelProduct.sellingPrice)} / {barcodeLabelProduct.unit}
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B5D3B] text-white text-xs font-semibold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print Sticker
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
