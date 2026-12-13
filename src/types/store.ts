export type UserRole = 'super_admin' | 'shop_admin' | 'staff';

export type ProductUnit = 'pcs' | 'pack' | 'kg' | 'g' | 'L' | 'ml';

export type PaymentMethod = 'cash' | 'upi' | 'upi_qr' | 'card' | 'other';

export type PaymentStatus = 'paid' | 'pending_verification' | 'failed';

export type SubscriptionPlan = 'starter' | 'pro' | 'enterprise';

export type SubscriptionStatus = 'active' | 'trial' | 'suspended';

export interface UserPermissions {
  canBill: boolean;
  canApplyDiscount: boolean;
  canViewReports: boolean;
  canManageInventory: boolean;
  canModifyPrices: boolean;
}

export interface UserAccount {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  shopId: string;
  status: 'active' | 'disabled';
  permissions: UserPermissions;
  inviteId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ShopInvite {
  email: string;
  shopId: string;
  role: 'shop_admin' | 'staff';
  displayName: string;
  permissions: UserPermissions;
  invitedBy: string;
  status: 'pending' | 'accepted';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Shop {
  id: string;
  name: string;
  tagline?: string;
  ownerEmail: string;
  ownerUid: string;
  upiId: string;
  upiMerchantName?: string;
  gstNumber?: string;
  defaultGstRate: number;
  defaultDiscountPercent: number;
  address?: string;
  phone?: string;
  logoUrl?: string;
  invoicePrefix: string;
  invoiceFooter?: string;
  adminPin?: string;
  subscriptionPlan: SubscriptionPlan;
  subscriptionStatus: SubscriptionStatus;
  active: boolean;
  paymentMethods: PaymentMethod[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ShopMember {
  uid: string;
  shopId: string;
  email: string;
  displayName: string;
  role: UserRole;
  permissions: UserPermissions;
  inviteId?: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Product {
  id: string;
  shopId: string;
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
  imageUrl?: string;
  supplierName?: string;
  expiryDate?: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BarcodeMapping {
  barcode: string;
  productId: string;
  shopId: string;
  createdAt?: unknown;
}

export interface CartItem {
  productId: string;
  name: string;
  barcode: string;
  unitPrice: number;
  purchasePrice: number;
  quantity: number;
  unit: ProductUnit;
  allowDecimalQty: boolean;
  availableStock: number;
  taxRate: number;
  lineTotal: number;
  imageUrl?: string;
}

export interface TransactionItemSnapshot {
  productId: string;
  name: string;
  barcode: string;
  unitPrice: number;
  purchasePrice: number;
  quantity: number;
  unit: ProductUnit;
  taxRate: number;
  lineTotal: number;
}

export interface Transaction {
  id: string;
  invoiceNumber: string;
  shopId: string;
  cashierUid: string;
  cashierName: string;
  items: TransactionItemSnapshot[];
  subtotal: number;
  taxAmount: number;
  discountAmount: number;
  grandTotal: number;
  estimatedProfit: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  upiReference?: string;
  cashReceived?: number;
  changeReturned?: number;
  clientTxId: string;
  syncedFromOffline: boolean;
  offlineTimestamp?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PendingOfflineTx {
  clientTxId: string;
  shopId: string;
  transaction: Transaction;
  stockDeductions: { productId: string; productName: string; qty: number; previousStock: number; newStock: number }[];
  queuedAt: string;
}

export interface StockMovement {
  id: string;
  shopId: string;
  productId: string;
  productName: string;
  type: 'purchase' | 'sale' | 'adjustment' | 'return' | 'expired';
  quantityDelta: number;
  previousStock: number;
  newStock: number;
  unitCost?: number;
  supplierName?: string;
  supplierInvoice?: string;
  notes?: string;
  performedByUid: string;
  performedByName: string;
  createdAt?: unknown;
}

export interface AuditLog {
  id: string;
  shopId: string;
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt?: unknown;
}

export type AppScreen =
  | 'billing'
  | 'inventory'
  | 'analytics'
  | 'admin'
  | 'settings'
  | 'super_admin'
  | 'transactions';

// Schema validation constants synchronized with firebase-blueprint.json
export const SCHEMA_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  ID_MAX: 128,
  NAME_MAX: 120,
  PRODUCT_NAME_MAX: 140,
  BARCODE_MAX: 64,
  CATEGORY_MAX: 64,
  ADDRESS_MAX: 300,
  NOTES_MAX: 240,
  AUDIT_DETAILS_MAX: 400,
  MAX_BARCODES_PER_PRODUCT: 10,
  MAX_ITEMS_PER_TX: 100,
} as const;

export const DEFAULT_STAFF_PERMISSIONS: UserPermissions = {
  canBill: true,
  canApplyDiscount: false,
  canViewReports: false,
  canManageInventory: false,
  canModifyPrices: false,
};

export const FULL_ADMIN_PERMISSIONS: UserPermissions = {
  canBill: true,
  canApplyDiscount: true,
  canViewReports: true,
  canManageInventory: true,
  canModifyPrices: true,
};
