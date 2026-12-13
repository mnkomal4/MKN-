import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
  DEFAULT_SHOP_ID,
  OperationType,
  db,
  emailToInviteId,
  handleFirestoreError,
  sanitizeId,
} from './firebase';
import {
  cacheShopBarcodes,
  cacheShopInfo,
  cacheShopProducts,
  cacheTransactions,
  deductOfflineProductStock,
  enqueueOfflineTransaction,
  getCachedProducts,
  getCachedShopInfo,
  getCachedTransactions,
  getPendingOfflineTransactions,
  removePendingOfflineTransaction,
} from './offlineDb';
import { SAMPLE_MKN_PRODUCTS } from './sampleData';
import type {
  AuditLog,
  BarcodeMapping,
  PaymentMethod,
  PendingOfflineTx,
  Product,
  ProductUnit,
  Shop,
  ShopInvite,
  ShopMember,
  StockMovement,
  SubscriptionPlan,
  SubscriptionStatus,
  Transaction,
  UserAccount,
  UserPermissions,
  UserRole,
} from '../types/store';
import { FULL_ADMIN_PERMISSIONS, SCHEMA_LIMITS } from '../types/store';

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out as T;
}

export function normalizeBarcodeKey(code: string): string {
  return sanitizeId(code.trim()).slice(0, SCHEMA_LIMITS.BARCODE_MAX);
}

export async function createAuditLog(
  shopId: string,
  actor: { uid: string; displayName: string; role: UserRole },
  action: string,
  targetType: string,
  targetId: string,
  details: string
): Promise<void> {
  const logId = sanitizeId(`log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const path = `shops/${shopId}/audit_logs/${logId}`;
  try {
    await setDoc(doc(db, 'shops', shopId, 'audit_logs', logId), {
      id: logId,
      shopId,
      actorUid: actor.uid,
      actorName: actor.displayName.slice(0, 120),
      actorRole: actor.role,
      action: action.slice(0, 100),
      targetType: targetType.slice(0, 64),
      targetId: targetId.slice(0, 128),
      details: details.slice(0, SCHEMA_LIMITS.AUDIT_DETAILS_MAX),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    // Audit logging should not crash offline flows
    if (navigator.onLine) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }
}

export type BootstrapResult =
  | { status: 'ready'; user: UserAccount; shop: Shop }
  | { status: 'uninvited'; email: string; displayName: string }
  | { status: 'disabled'; email: string }
  | { status: 'needs_verified_email'; email: string; emailVerified: boolean };

export async function bootstrapUserSession(firebaseUser: User): Promise<BootstrapResult> {
  if (!firebaseUser.email || !firebaseUser.emailVerified) {
    try {
      await firebaseUser.reload();
    } catch {
      // Ignore reload failure if offline
    }
  }

  const resolvedEmail =
    firebaseUser.email ||
    firebaseUser.providerData?.find((p) => p?.email)?.email ||
    '';
  const email = resolvedEmail.trim().toLowerCase();
  const displayName = (firebaseUser.displayName || email.split('@')[0] || 'Store User').slice(0, 120);
  const uid = firebaseUser.uid;
  const isBootstrappedOwner =
    Boolean(firebaseUser.emailVerified) && email === BOOTSTRAPPED_SUPER_ADMIN_EMAIL.toLowerCase();

  // 1. Check existing user doc (always allowed for signed-in user's own UID)
  let existingUser: UserAccount | null = null;
  try {
    const userSnap = await getDoc(doc(db, 'users', uid));
    if (userSnap.exists()) {
      existingUser = userSnap.data() as UserAccount;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}`);
  }

  // If no verified email is present on the auth token, do not attempt verified-only Firestore queries
  if (!email || !firebaseUser.emailVerified) {
    return {
      status: 'needs_verified_email',
      email,
      emailVerified: Boolean(firebaseUser.emailVerified),
    };
  }

  // 2. If bootstrapped owner, ensure user doc + MKN PROVISION STORE + sample products exist
  if (isBootstrappedOwner) {
    const shopId = existingUser?.shopId || DEFAULT_SHOP_ID;

    if (!existingUser) {
      const account: UserAccount = {
        uid,
        email,
        displayName,
        role: 'super_admin',
        shopId,
        status: 'active',
        permissions: FULL_ADMIN_PERMISSIONS,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      try {
        await setDoc(doc(db, 'users', uid), account);
        existingUser = account;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${uid}`);
      }
    }

    // Ensure default shop MKN PROVISION STORE exists
    let shopDoc: Shop | null = null;
    try {
      const shopSnap = await getDoc(doc(db, 'shops', DEFAULT_SHOP_ID));
      if (shopSnap.exists()) {
        shopDoc = shopSnap.data() as Shop;
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `shops/${DEFAULT_SHOP_ID}`);
    }

    if (!shopDoc) {
      const batch = writeBatch(db);
      const newShop: Shop = {
        id: DEFAULT_SHOP_ID,
        name: 'MKN PROVISION STORE',
        tagline: 'Fresh Groceries, Daily Provisions & Smart Express Billing',
        ownerEmail: email,
        ownerUid: uid,
        upiId: 'mknprovision@upi',
        upiMerchantName: 'MKN PROVISION STORE',
        gstNumber: '29AABCM1234F1Z5',
        defaultGstRate: 0,
        defaultDiscountPercent: 0,
        address: '42 Market Main Road, Provision Square',
        phone: '+91 98765 43210',
        invoicePrefix: 'MKN',
        invoiceFooter: 'Thank you for shopping at MKN PROVISION STORE!',
        subscriptionPlan: 'enterprise',
        subscriptionStatus: 'active',
        active: true,
        paymentMethods: ['cash', 'upi_qr', 'upi', 'card', 'other'],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      batch.set(doc(db, 'shops', DEFAULT_SHOP_ID), stripUndefined(newShop as unknown as Record<string, unknown>));

      const memberRecord: ShopMember = {
        uid,
        shopId: DEFAULT_SHOP_ID,
        email,
        displayName,
        role: 'super_admin',
        permissions: FULL_ADMIN_PERMISSIONS,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      batch.set(doc(db, 'shops', DEFAULT_SHOP_ID, 'members', uid), memberRecord);

      for (const seed of SAMPLE_MKN_PRODUCTS) {
        const productDoc: Product = {
          id: seed.id,
          shopId: DEFAULT_SHOP_ID,
          name: seed.name,
          sku: seed.sku,
          primaryBarcode: seed.primaryBarcode,
          barcodes: seed.barcodes,
          category: seed.category,
          purchasePrice: seed.purchasePrice,
          sellingPrice: seed.sellingPrice,
          taxRate: seed.taxRate,
          stock: seed.stock,
          minStockAlert: seed.minStockAlert,
          unit: seed.unit,
          allowDecimalQty: seed.allowDecimalQty,
          imageUrl: seed.imageUrl,
          supplierName: seed.supplierName,
          expiryDate: seed.expiryDate,
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        batch.set(
          doc(db, 'shops', DEFAULT_SHOP_ID, 'products', seed.id),
          stripUndefined(productDoc as unknown as Record<string, unknown>)
        );

        for (const code of seed.barcodes) {
          const bKey = normalizeBarcodeKey(code);
          batch.set(doc(db, 'shops', DEFAULT_SHOP_ID, 'barcodes', bKey), {
            barcode: bKey,
            productId: seed.id,
            shopId: DEFAULT_SHOP_ID,
            createdAt: serverTimestamp(),
          });
        }
      }

      try {
        await batch.commit();
        shopDoc = newShop;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `shops/${DEFAULT_SHOP_ID}`);
      }
    } else {
      // Ensure super_admin member exists in active shop
      try {
        const memSnap = await getDoc(doc(db, 'shops', shopId, 'members', uid));
        if (!memSnap.exists()) {
          await setDoc(doc(db, 'shops', shopId, 'members', uid), {
            uid,
            shopId,
            email,
            displayName,
            role: 'super_admin',
            permissions: FULL_ADMIN_PERMISSIONS,
            active: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `shops/${shopId}/members/${uid}`);
      }
      if (shopId !== DEFAULT_SHOP_ID) {
        const activeShopSnap = await getDoc(doc(db, 'shops', shopId));
        if (activeShopSnap.exists()) {
          shopDoc = activeShopSnap.data() as Shop;
        }
      }
    }

    await cacheShopInfo(shopDoc);
    return { status: 'ready', user: existingUser, shop: shopDoc };
  }

  // 3. Non-owner user: check if existing user or pending invite
  if (existingUser) {
    if (existingUser.status === 'disabled') {
      return { status: 'disabled', email };
    }
    try {
      const shopSnap = await getDoc(doc(db, 'shops', existingUser.shopId));
      if (!shopSnap.exists()) {
        return { status: 'uninvited', email, displayName };
      }
      const shop = shopSnap.data() as Shop;
      await cacheShopInfo(shop);
      return { status: 'ready', user: existingUser, shop };
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `shops/${existingUser.shopId}`);
    }
  }

  // Check invite by deterministic email hex
  const inviteId = emailToInviteId(email);
  try {
    const inviteSnap = await getDoc(doc(db, 'invites', inviteId));
    if (inviteSnap.exists()) {
      const invite = inviteSnap.data() as ShopInvite;
      if (invite.status === 'pending') {
        const batch = writeBatch(db);
        const newAccount: UserAccount = {
          uid,
          email,
          displayName: invite.displayName || displayName,
          role: invite.role,
          shopId: invite.shopId,
          status: 'active',
          permissions: invite.permissions,
          inviteId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        batch.set(doc(db, 'users', uid), newAccount);
        batch.set(doc(db, 'shops', invite.shopId, 'members', uid), {
          uid,
          shopId: invite.shopId,
          email,
          displayName: invite.displayName || displayName,
          role: invite.role,
          permissions: invite.permissions,
          inviteId,
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'invites', inviteId), {
          status: 'accepted',
          updatedAt: serverTimestamp(),
        });
        await batch.commit();

        const shopSnap = await getDoc(doc(db, 'shops', invite.shopId));
        const shop = shopSnap.data() as Shop;
        await cacheShopInfo(shop);
        return { status: 'ready', user: newAccount, shop };
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `invites/${inviteId}`);
  }

  return { status: 'uninvited', email, displayName };
}

export interface ShopDataBundle {
  shop: Shop | null;
  products: Product[];
  barcodes: BarcodeMapping[];
  transactions: Transaction[];
  stockMovements: StockMovement[];
  members: ShopMember[];
  invites: ShopInvite[];
  auditLogs: AuditLog[];
  pendingOfflineCount: number;
  fromOfflineCache: boolean;
}

export async function loadShopBundle(
  shopId: string,
  role: UserRole,
  isOnline: boolean
): Promise<ShopDataBundle> {
  const pendingOffline = await getPendingOfflineTransactions(shopId);

  if (!isOnline) {
    const [cachedShop, cachedProducts, cachedTxs] = await Promise.all([
      getCachedShopInfo(shopId),
      getCachedProducts(shopId),
      getCachedTransactions(shopId),
    ]);
    return {
      shop: cachedShop,
      products: cachedProducts,
      barcodes: [],
      transactions: cachedTxs,
      stockMovements: [],
      members: [],
      invites: [],
      auditLogs: [],
      pendingOfflineCount: pendingOffline.length,
      fromOfflineCache: true,
    };
  }

  try {
    const [shopSnap, prodSnap, barcodeSnap, txSnap, moveSnap] = await Promise.all([
      getDoc(doc(db, 'shops', shopId)),
      getDocs(query(collection(db, 'shops', shopId, 'products'), limit(500))),
      getDocs(query(collection(db, 'shops', shopId, 'barcodes'), limit(800))),
      getDocs(
        query(
          collection(db, 'shops', shopId, 'transactions'),
          orderBy('createdAt', 'desc'),
          limit(200)
        )
      ),
      getDocs(
        query(
          collection(db, 'shops', shopId, 'stock_movements'),
          orderBy('createdAt', 'desc'),
          limit(150)
        )
      ),
    ]);

    const shop = shopSnap.exists() ? (shopSnap.data() as Shop) : null;
    const products = prodSnap.docs.map((d) => d.data() as Product);
    const barcodes = barcodeSnap.docs.map((d) => d.data() as BarcodeMapping);
    const transactions = txSnap.docs.map((d) => d.data() as Transaction);
    const stockMovements = moveSnap.docs.map((d) => d.data() as StockMovement);

    let members: ShopMember[] = [];
    let invites: ShopInvite[] = [];
    let auditLogs: AuditLog[] = [];

    if (role === 'super_admin' || role === 'shop_admin') {
      const [memSnap, invSnap, logSnap] = await Promise.all([
        getDocs(query(collection(db, 'shops', shopId, 'members'), limit(100))),
        getDocs(
          query(collection(db, 'invites'), where('shopId', '==', shopId), limit(100))
        ),
        getDocs(
          query(
            collection(db, 'shops', shopId, 'audit_logs'),
            orderBy('createdAt', 'desc'),
            limit(100)
          )
        ),
      ]);
      members = memSnap.docs.map((d) => d.data() as ShopMember);
      invites = invSnap.docs.map((d) => d.data() as ShopInvite);
      auditLogs = logSnap.docs.map((d) => d.data() as AuditLog);
    }

    if (shop) await cacheShopInfo(shop);
    await Promise.all([
      cacheShopProducts(shopId, products),
      cacheShopBarcodes(shopId, barcodes),
      cacheTransactions(shopId, transactions),
    ]);

    return {
      shop,
      products,
      barcodes,
      transactions,
      stockMovements,
      members,
      invites,
      auditLogs,
      pendingOfflineCount: pendingOffline.length,
      fromOfflineCache: false,
    };
  } catch (err) {
    // Graceful fallback to IndexedDB if network drops mid-flight
    const [cachedShop, cachedProducts, cachedTxs] = await Promise.all([
      getCachedShopInfo(shopId),
      getCachedProducts(shopId),
      getCachedTransactions(shopId),
    ]);
    if (cachedProducts.length > 0 || cachedShop) {
      return {
        shop: cachedShop,
        products: cachedProducts,
        barcodes: [],
        transactions: cachedTxs,
        stockMovements: [],
        members: [],
        invites: [],
        auditLogs: [],
        pendingOfflineCount: pendingOffline.length,
        fromOfflineCache: true,
      };
    }
    handleFirestoreError(err, OperationType.LIST, `shops/${shopId}`);
  }
}

export async function completeBillingTransaction(params: {
  shop: Shop;
  cashier: UserAccount;
  products: Product[];
  txDraft: Omit<Transaction, 'createdAt' | 'updatedAt'>;
  isOnline: boolean;
}): Promise<{ transaction: Transaction; queuedOffline: boolean }> {
  const { shop, cashier, products, txDraft, isOnline } = params;
  const shopId = shop.id;

  const stockDeductions = txDraft.items.map((item) => {
    const prod = products.find((p) => p.id === item.productId);
    const prev = prod ? prod.stock : item.quantity;
    const next = Math.max(0, Number((prev - item.quantity).toFixed(3)));
    return {
      productId: item.productId,
      productName: item.name,
      qty: item.quantity,
      previousStock: prev,
      newStock: next,
    };
  });

  if (!isOnline) {
    const offlineTx: Transaction = {
      ...txDraft,
      syncedFromOffline: true,
      offlineTimestamp: txDraft.offlineTimestamp || new Date().toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await enqueueOfflineTransaction({
      clientTxId: txDraft.clientTxId,
      shopId,
      transaction: offlineTx,
      stockDeductions,
      queuedAt: new Date().toISOString(),
    });
    await deductOfflineProductStock(
      shopId,
      stockDeductions.map((d) => ({ productId: d.productId, qty: d.qty }))
    );
    return { transaction: offlineTx, queuedOffline: true };
  }

  try {
    // Prevent duplicate transaction writes if retried
    const existingRef = doc(db, 'shops', shopId, 'transactions', txDraft.id);
    const existingSnap = await getDoc(existingRef);
    if (existingSnap.exists()) {
      return { transaction: existingSnap.data() as Transaction, queuedOffline: false };
    }

    const batch = writeBatch(db);
    const cleanTx = stripUndefined({
      ...txDraft,
      syncedFromOffline: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    } as Record<string, unknown>);
    batch.set(existingRef, cleanTx);

    for (const d of stockDeductions) {
      const prodRef = doc(db, 'shops', shopId, 'products', d.productId);
      batch.update(prodRef, {
        stock: d.newStock,
        updatedAt: serverTimestamp(),
      });

      const moveId = sanitizeId(`mov_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
      batch.set(doc(db, 'shops', shopId, 'stock_movements', moveId), {
        id: moveId,
        shopId,
        productId: d.productId,
        productName: d.productName.slice(0, 140),
        type: 'sale',
        quantityDelta: -d.qty,
        previousStock: d.previousStock,
        newStock: d.newStock,
        notes: `Bill ${txDraft.invoiceNumber}`,
        performedByUid: cashier.uid,
        performedByName: cashier.displayName.slice(0, 120),
        createdAt: serverTimestamp(),
      });
    }

    const logId = sanitizeId(`log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
    batch.set(doc(db, 'shops', shopId, 'audit_logs', logId), {
      id: logId,
      shopId,
      actorUid: cashier.uid,
      actorName: cashier.displayName.slice(0, 120),
      actorRole: cashier.role,
      action: 'BILL_COMPLETED',
      targetType: 'transaction',
      targetId: txDraft.id,
      details: `Invoice ${txDraft.invoiceNumber} · Rs.${txDraft.grandTotal.toFixed(2)} via ${txDraft.paymentMethod}`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    await deductOfflineProductStock(
      shopId,
      stockDeductions.map((d) => ({ productId: d.productId, qty: d.qty }))
    );

    return {
      transaction: {
        ...txDraft,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      queuedOffline: false,
    };
  } catch (err) {
    // If offline or transient connectivity issue, queue safely in IndexedDB
    if (!navigator.onLine || (err instanceof Error && err.message.includes('offline'))) {
      const offlineTx: Transaction = {
        ...txDraft,
        syncedFromOffline: true,
        offlineTimestamp: txDraft.offlineTimestamp || new Date().toISOString(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await enqueueOfflineTransaction({
        clientTxId: txDraft.clientTxId,
        shopId,
        transaction: offlineTx,
        stockDeductions,
        queuedAt: new Date().toISOString(),
      });
      await deductOfflineProductStock(
        shopId,
        stockDeductions.map((d) => ({ productId: d.productId, qty: d.qty }))
      );
      return { transaction: offlineTx, queuedOffline: true };
    }
    handleFirestoreError(err, OperationType.WRITE, `shops/${shopId}/transactions/${txDraft.id}`);
  }
}

export async function syncPendingOfflineTransactions(
  shopId: string,
  actor: UserAccount
): Promise<{ syncedCount: number; skippedDuplicates: number }> {
  const queue = await getPendingOfflineTransactions(shopId);
  let syncedCount = 0;
  let skippedDuplicates = 0;

  for (const item of queue) {
    const txRef = doc(db, 'shops', shopId, 'transactions', item.transaction.id);
    try {
      const snap = await getDoc(txRef);
      if (snap.exists()) {
        await removePendingOfflineTransaction(item.clientTxId);
        skippedDuplicates += 1;
        continue;
      }

      const batch = writeBatch(db);
      const { createdAt: _c, updatedAt: _u, ...restTx } = item.transaction;
      batch.set(
        txRef,
        stripUndefined({
          ...restTx,
          syncedFromOffline: true,
          offlineTimestamp: item.transaction.offlineTimestamp || item.queuedAt,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        } as Record<string, unknown>)
      );

      for (const d of item.stockDeductions) {
        const prodRef = doc(db, 'shops', shopId, 'products', d.productId);
        const prodSnap = await getDoc(prodRef);
        if (prodSnap.exists()) {
          const currentStock = (prodSnap.data() as Product).stock;
          const nextStock = Math.max(0, Number((currentStock - d.qty).toFixed(3)));
          batch.update(prodRef, {
            stock: nextStock,
            updatedAt: serverTimestamp(),
          });

          const moveId = sanitizeId(`mov_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
          batch.set(doc(db, 'shops', shopId, 'stock_movements', moveId), {
            id: moveId,
            shopId,
            productId: d.productId,
            productName: d.productName.slice(0, 140),
            type: 'sale',
            quantityDelta: -d.qty,
            previousStock: currentStock,
            newStock: nextStock,
            notes: `Offline Sync ${item.transaction.invoiceNumber}`,
            performedByUid: actor.uid,
            performedByName: actor.displayName.slice(0, 120),
            createdAt: serverTimestamp(),
          });
        }
      }

      await batch.commit();
      await removePendingOfflineTransaction(item.clientTxId);
      syncedCount += 1;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `shops/${shopId}/transactions/${item.transaction.id}`);
    }
  }

  return { syncedCount, skippedDuplicates };
}

export async function verifyPendingPayment(
  shopId: string,
  txId: string,
  status: 'paid' | 'failed',
  upiReference: string,
  actor: UserAccount
): Promise<void> {
  const path = `shops/${shopId}/transactions/${txId}`;
  try {
    await updateDoc(doc(db, 'shops', shopId, 'transactions', txId), {
      paymentStatus: status,
      upiReference: upiReference.trim().slice(0, 128),
      updatedAt: serverTimestamp(),
    });
    await createAuditLog(
      shopId,
      actor,
      status === 'paid' ? 'PAYMENT_VERIFIED' : 'PAYMENT_FAILED',
      'transaction',
      txId,
      `Payment marked ${status}${upiReference ? ` (Ref: ${upiReference})` : ''}`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function saveProduct(params: {
  shopId: string;
  product: Omit<Product, 'createdAt' | 'updatedAt'>;
  isNew: boolean;
  existingBarcodes: BarcodeMapping[];
  actor: UserAccount;
}): Promise<void> {
  const { shopId, product, isNew, existingBarcodes, actor } = params;
  const cleanBarcodes = Array.from(
    new Set(
      [product.primaryBarcode, ...product.barcodes]
        .map((b) => b.trim())
        .filter(Boolean)
    )
  ).slice(0, SCHEMA_LIMITS.MAX_BARCODES_PER_PRODUCT);

  // Prevent duplicate barcode registration across other products
  for (const code of cleanBarcodes) {
    const bKey = normalizeBarcodeKey(code);
    const conflict = existingBarcodes.find(
      (m) => m.barcode === bKey && m.productId !== product.id
    );
    if (conflict) {
      throw new Error(`Barcode "${code}" is already registered to another product.`);
    }
  }

  const batch = writeBatch(db);
  const prodRef = doc(db, 'shops', shopId, 'products', product.id);
  const payload = stripUndefined({
    ...product,
    primaryBarcode: cleanBarcodes[0] || product.primaryBarcode,
    barcodes: cleanBarcodes,
    name: product.name.trim().slice(0, SCHEMA_LIMITS.PRODUCT_NAME_MAX),
    sku: product.sku.trim().slice(0, 64),
    category: product.category.trim().slice(0, SCHEMA_LIMITS.CATEGORY_MAX),
    updatedAt: serverTimestamp(),
    ...(isNew ? { createdAt: serverTimestamp() } : {}),
  } as Record<string, unknown>);

  if (isNew) {
    batch.set(prodRef, payload);
  } else {
    // Remove stale barcode mappings for this product
    for (const oldMap of existingBarcodes) {
      if (oldMap.productId === product.id) {
        const stillPresent = cleanBarcodes.some(
          (c) => normalizeBarcodeKey(c) === oldMap.barcode
        );
        if (!stillPresent) {
          batch.delete(doc(db, 'shops', shopId, 'barcodes', oldMap.barcode));
        }
      }
    }
    batch.update(prodRef, payload);
  }

  for (const code of cleanBarcodes) {
    const bKey = normalizeBarcodeKey(code);
    const existsForSame = existingBarcodes.some(
      (m) => m.barcode === bKey && m.productId === product.id
    );
    if (!existsForSame) {
      batch.set(doc(db, 'shops', shopId, 'barcodes', bKey), {
        barcode: bKey,
        productId: product.id,
        shopId,
        createdAt: serverTimestamp(),
      });
    }
  }

  try {
    await batch.commit();
    await createAuditLog(
      shopId,
      actor,
      isNew ? 'PRODUCT_CREATED' : 'PRODUCT_UPDATED',
      'product',
      product.id,
      `${product.name} · Selling Rs.${product.sellingPrice} · Stock ${product.stock} ${product.unit}`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `shops/${shopId}/products/${product.id}`);
  }
}

export async function deleteProduct(
  shopId: string,
  product: Product,
  actor: UserAccount
): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'shops', shopId, 'products', product.id));
  for (const code of product.barcodes) {
    batch.delete(doc(db, 'shops', shopId, 'barcodes', normalizeBarcodeKey(code)));
  }
  try {
    await batch.commit();
    await createAuditLog(
      shopId,
      actor,
      'PRODUCT_DELETED',
      'product',
      product.id,
      `Deleted ${product.name} (${product.primaryBarcode})`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `shops/${shopId}/products/${product.id}`);
  }
}

export async function recordStockPurchase(params: {
  shopId: string;
  product: Product;
  type: 'purchase' | 'adjustment' | 'return' | 'expired';
  quantityDelta: number;
  unitCost?: number;
  supplierName?: string;
  supplierInvoice?: string;
  notes?: string;
  actor: UserAccount;
}): Promise<void> {
  const { shopId, product, type, quantityDelta, unitCost, supplierName, supplierInvoice, notes, actor } =
    params;
  const previousStock = product.stock;
  const newStock = Math.max(0, Number((previousStock + quantityDelta).toFixed(3)));
  const moveId = sanitizeId(`mov_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);

  const batch = writeBatch(db);
  batch.update(doc(db, 'shops', shopId, 'products', product.id), {
    stock: newStock,
    ...(typeof unitCost === 'number' && unitCost >= 0 ? { purchasePrice: unitCost } : {}),
    ...(supplierName ? { supplierName: supplierName.slice(0, 120) } : {}),
    updatedAt: serverTimestamp(),
  });
  batch.set(
    doc(db, 'shops', shopId, 'stock_movements', moveId),
    stripUndefined({
      id: moveId,
      shopId,
      productId: product.id,
      productName: product.name.slice(0, 140),
      type,
      quantityDelta,
      previousStock,
      newStock,
      unitCost,
      supplierName: supplierName?.slice(0, 120),
      supplierInvoice: supplierInvoice?.slice(0, 64),
      notes: notes?.slice(0, 240),
      performedByUid: actor.uid,
      performedByName: actor.displayName.slice(0, 120),
      createdAt: serverTimestamp(),
    })
  );

  try {
    await batch.commit();
    await createAuditLog(
      shopId,
      actor,
      'STOCK_MOVEMENT',
      'product',
      product.id,
      `${type.toUpperCase()}: ${quantityDelta >= 0 ? '+' : ''}${quantityDelta} ${product.unit} (New: ${newStock})`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `shops/${shopId}/stock_movements/${moveId}`);
  }
}

export async function bulkImportProducts(params: {
  shopId: string;
  rows: Array<{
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
  }>;
  existingBarcodes: BarcodeMapping[];
  actor: UserAccount;
}): Promise<{ imported: number; skippedDuplicates: number }> {
  const { shopId, rows, existingBarcodes, actor } = params;
  const usedBarcodes = new Set(existingBarcodes.map((m) => m.barcode));
  let imported = 0;
  let skippedDuplicates = 0;

  const batch = writeBatch(db);
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const bKey = normalizeBarcodeKey(r.primaryBarcode);
    if (usedBarcodes.has(bKey)) {
      skippedDuplicates += 1;
      continue;
    }
    usedBarcodes.add(bKey);
    const prodId = sanitizeId(`prod_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 5)}`);
    const product: Product = {
      id: prodId,
      shopId,
      name: r.name,
      sku: r.sku,
      primaryBarcode: r.primaryBarcode,
      barcodes: r.barcodes,
      category: r.category,
      purchasePrice: r.purchasePrice,
      sellingPrice: r.sellingPrice,
      taxRate: r.taxRate,
      stock: r.stock,
      minStockAlert: r.minStockAlert,
      unit: r.unit,
      allowDecimalQty: r.allowDecimalQty,
      supplierName: r.supplierName,
      expiryDate: r.expiryDate,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    batch.set(
      doc(db, 'shops', shopId, 'products', prodId),
      stripUndefined(product as unknown as Record<string, unknown>)
    );
    for (const c of r.barcodes) {
      const k = normalizeBarcodeKey(c);
      batch.set(doc(db, 'shops', shopId, 'barcodes', k), {
        barcode: k,
        productId: prodId,
        shopId,
        createdAt: serverTimestamp(),
      });
    }
    imported += 1;
  }

  if (imported > 0) {
    try {
      await batch.commit();
      await createAuditLog(
        shopId,
        actor,
        'BULK_IMPORT',
        'product',
        shopId,
        `Imported ${imported} products (${skippedDuplicates} duplicate barcodes skipped)`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `shops/${shopId}/products`);
    }
  }
  return { imported, skippedDuplicates };
}

export async function updateShopSettings(
  shopId: string,
  updates: Partial<Shop>,
  actor: UserAccount
): Promise<void> {
  const path = `shops/${shopId}`;
  try {
    const clean = stripUndefined({
      name: updates.name,
      tagline: updates.tagline,
      upiId: updates.upiId,
      upiMerchantName: updates.upiMerchantName,
      gstNumber: updates.gstNumber,
      defaultGstRate: updates.defaultGstRate,
      defaultDiscountPercent: updates.defaultDiscountPercent,
      address: updates.address,
      phone: updates.phone,
      logoUrl: updates.logoUrl,
      invoicePrefix: updates.invoicePrefix,
      invoiceFooter: updates.invoiceFooter,
      adminPin: updates.adminPin,
      paymentMethods: updates.paymentMethods,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'shops', shopId), clean);
    await createAuditLog(
      shopId,
      actor,
      'SETTINGS_UPDATED',
      'shop',
      shopId,
      `Updated store settings for ${updates.name || shopId}`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function inviteStaffMember(params: {
  shopId: string;
  email: string;
  displayName: string;
  role: 'shop_admin' | 'staff';
  permissions: UserPermissions;
  actor: UserAccount;
}): Promise<void> {
  const { shopId, email, displayName, role, permissions, actor } = params;
  const normalizedEmail = email.trim().toLowerCase();
  const inviteId = emailToInviteId(normalizedEmail);
  const path = `invites/${inviteId}`;
  try {
    await setDoc(doc(db, 'invites', inviteId), {
      email: normalizedEmail,
      shopId,
      role,
      displayName: displayName.trim().slice(0, 120),
      permissions,
      invitedBy: actor.uid,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await createAuditLog(
      shopId,
      actor,
      'STAFF_INVITED',
      'invite',
      inviteId,
      `Invited ${normalizedEmail} as ${role}`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateMemberPermissions(params: {
  shopId: string;
  member: ShopMember;
  role: 'shop_admin' | 'staff';
  permissions: UserPermissions;
  active: boolean;
  actor: UserAccount;
}): Promise<void> {
  const { shopId, member, role, permissions, active, actor } = params;
  const batch = writeBatch(db);
  batch.update(doc(db, 'shops', shopId, 'members', member.uid), {
    role,
    permissions,
    active,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'users', member.uid), {
    role,
    permissions,
    status: active ? 'active' : 'disabled',
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
    await createAuditLog(
      shopId,
      actor,
      'MEMBER_UPDATED',
      'member',
      member.uid,
      `Updated ${member.email}: role=${role}, active=${active}`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `shops/${shopId}/members/${member.uid}`);
  }
}

export async function deleteShopInvite(
  shopId: string,
  email: string,
  actor: UserAccount
): Promise<void> {
  const inviteId = emailToInviteId(email);
  try {
    await deleteDoc(doc(db, 'invites', inviteId));
    await createAuditLog(shopId, actor, 'INVITE_REVOKED', 'invite', inviteId, `Revoked invite for ${email}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `invites/${inviteId}`);
  }
}

// --- Super Admin Multi-Shop Management ---
export async function listAllShops(): Promise<Shop[]> {
  try {
    const snap = await getDocs(query(collection(db, 'shops'), limit(100)));
    return snap.docs.map((d) => d.data() as Shop);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'shops');
  }
}

export async function createNewShop(params: {
  name: string;
  ownerEmail: string;
  ownerName: string;
  upiId: string;
  address: string;
  phone: string;
  invoicePrefix: string;
  subscriptionPlan: SubscriptionPlan;
  actor: UserAccount;
}): Promise<Shop> {
  const shopId = sanitizeId(
    `${params.name.toLowerCase().replace(/\s+/g, '-')}-${Math.random().toString(36).slice(2, 6)}`
  );
  const normalizedOwnerEmail = params.ownerEmail.trim().toLowerCase();
  const newShop: Shop = {
    id: shopId,
    name: params.name.trim().slice(0, 120),
    tagline: 'Smart Grocery & Provision Billing',
    ownerEmail: normalizedOwnerEmail,
    ownerUid: params.actor.uid,
    upiId: params.upiId.trim() || `${shopId}@upi`,
    upiMerchantName: params.name.trim().slice(0, 120),
    defaultGstRate: 0,
    defaultDiscountPercent: 0,
    address: params.address.trim().slice(0, 300),
    phone: params.phone.trim().slice(0, 32),
    invoicePrefix: params.invoicePrefix.trim().toUpperCase().slice(0, 10) || 'INV',
    invoiceFooter: `Thank you for shopping at ${params.name.trim()}!`,
    subscriptionPlan: params.subscriptionPlan,
    subscriptionStatus: 'active',
    active: true,
    paymentMethods: ['cash', 'upi_qr', 'upi', 'card', 'other'] as PaymentMethod[],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(
    doc(db, 'shops', shopId),
    stripUndefined(newShop as unknown as Record<string, unknown>)
  );

  // Add super_admin as member so super_admin can always inspect/switch seamlessly
  batch.set(doc(db, 'shops', shopId, 'members', params.actor.uid), {
    uid: params.actor.uid,
    shopId,
    email: params.actor.email,
    displayName: params.actor.displayName,
    role: 'super_admin',
    permissions: FULL_ADMIN_PERMISSIONS,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Invite the designated shop owner as shop_admin if different from actor
  if (normalizedOwnerEmail !== params.actor.email.toLowerCase()) {
    const inviteId = emailToInviteId(normalizedOwnerEmail);
    batch.set(doc(db, 'invites', inviteId), {
      email: normalizedOwnerEmail,
      shopId,
      role: 'shop_admin',
      displayName: params.ownerName.trim() || normalizedOwnerEmail.split('@')[0],
      permissions: FULL_ADMIN_PERMISSIONS,
      invitedBy: params.actor.uid,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return newShop;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `shops/${shopId}`);
  }
}

export async function updateShopSubscriptionAndStatus(
  shopId: string,
  updates: {
    active: boolean;
    subscriptionPlan: SubscriptionPlan;
    subscriptionStatus: SubscriptionStatus;
  }
): Promise<void> {
  try {
    await updateDoc(doc(db, 'shops', shopId), {
      active: updates.active,
      subscriptionPlan: updates.subscriptionPlan,
      subscriptionStatus: updates.subscriptionStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `shops/${shopId}`);
  }
}
