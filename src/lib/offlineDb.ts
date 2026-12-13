import type {
  BarcodeMapping,
  PendingOfflineTx,
  Product,
  Shop,
  Transaction,
} from '../types/store';

const DB_NAME = 'mkn_provision_offline_v1';
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this browser'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('products')) {
        const store = db.createObjectStore('products', { keyPath: 'compositeKey' });
        store.createIndex('shopId', 'shopId', { unique: false });
      }
      if (!db.objectStoreNames.contains('barcodes')) {
        const store = db.createObjectStore('barcodes', { keyPath: 'compositeKey' });
        store.createIndex('shopId', 'shopId', { unique: false });
      }
      if (!db.objectStoreNames.contains('pending_transactions')) {
        const store = db.createObjectStore('pending_transactions', { keyPath: 'clientTxId' });
        store.createIndex('shopId', 'shopId', { unique: false });
      }
      if (!db.objectStoreNames.contains('cached_transactions')) {
        const store = db.createObjectStore('cached_transactions', { keyPath: 'compositeKey' });
        store.createIndex('shopId', 'shopId', { unique: false });
      }
      if (!db.objectStoreNames.contains('shop_cache')) {
        db.createObjectStore('shop_cache', { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txPromise<T>(
  storeName: string,
  mode: IDBTransactionMode,
  executor: (store: IDBObjectStore) => IDBRequest<T> | void
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        let req: IDBRequest<T> | void;
        try {
          req = executor(store);
        } catch (err) {
          reject(err);
          return;
        }
        tx.oncomplete = () => {
          resolve(req ? req.result : (undefined as T));
          db.close();
        };
        tx.onerror = () => {
          reject(tx.error);
          db.close();
        };
      })
  );
}

export async function cacheShopInfo(shop: Shop): Promise<void> {
  await txPromise('shop_cache', 'readwrite', (store) => store.put(shop));
}

export async function getCachedShopInfo(shopId: string): Promise<Shop | null> {
  const res = await txPromise<Shop | undefined>('shop_cache', 'readonly', (store) =>
    store.get(shopId)
  );
  return res ?? null;
}

export async function cacheShopProducts(shopId: string, products: Product[]): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('products', 'readwrite');
    const store = tx.objectStore('products');
    const idx = store.index('shopId');
    const range = IDBKeyRange.only(shopId);
    const cursorReq = idx.openKeyCursor(range);
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (cursor) {
        store.delete(cursor.primaryKey);
        cursor.continue();
      } else {
        for (const p of products) {
          store.put({ ...p, compositeKey: `${shopId}::${p.id}` });
        }
      }
    };
    tx.oncomplete = () => {
      resolve();
      db.close();
    };
    tx.onerror = () => {
      reject(tx.error);
      db.close();
    };
  });
}

export async function getCachedProducts(shopId: string): Promise<Product[]> {
  const db = await openDb();
  return new Promise<Product[]>((resolve, reject) => {
    const tx = db.transaction('products', 'readonly');
    const idx = tx.objectStore('products').index('shopId');
    const req = idx.getAll(IDBKeyRange.only(shopId));
    req.onsuccess = () => {
      const items = (req.result || []).map((row: Product & { compositeKey?: string }) => {
        const { compositeKey: _omit, ...rest } = row;
        return rest;
      });
      resolve(items);
    };
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

export async function cacheShopBarcodes(
  shopId: string,
  mappings: BarcodeMapping[]
): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('barcodes', 'readwrite');
    const store = tx.objectStore('barcodes');
    for (const m of mappings) {
      store.put({ ...m, compositeKey: `${shopId}::${m.barcode}` });
    }
    tx.oncomplete = () => {
      resolve();
      db.close();
    };
    tx.onerror = () => {
      reject(tx.error);
      db.close();
    };
  });
}

export async function lookupBarcodeOffline(
  shopId: string,
  barcode: string
): Promise<Product | null> {
  const clean = barcode.trim();
  const mapping = await txPromise<(BarcodeMapping & { compositeKey?: string }) | undefined>(
    'barcodes',
    'readonly',
    (store) => store.get(`${shopId}::${clean}`)
  );
  const products = await getCachedProducts(shopId);
  if (mapping) {
    const matched = products.find((p) => p.id === mapping.productId);
    if (matched) return matched;
  }
  return (
    products.find(
      (p) => p.primaryBarcode === clean || (p.barcodes && p.barcodes.includes(clean))
    ) ?? null
  );
}

export async function cacheTransactions(shopId: string, txs: Transaction[]): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('cached_transactions', 'readwrite');
    const store = tx.objectStore('cached_transactions');
    for (const item of txs) {
      store.put({ ...item, compositeKey: `${shopId}::${item.id}` });
    }
    tx.oncomplete = () => {
      resolve();
      db.close();
    };
    tx.onerror = () => {
      reject(tx.error);
      db.close();
    };
  });
}

export async function getCachedTransactions(shopId: string): Promise<Transaction[]> {
  const db = await openDb();
  return new Promise<Transaction[]>((resolve, reject) => {
    const tx = db.transaction('cached_transactions', 'readonly');
    const idx = tx.objectStore('cached_transactions').index('shopId');
    const req = idx.getAll(IDBKeyRange.only(shopId));
    req.onsuccess = () => {
      const items = (req.result || []).map((row: Transaction & { compositeKey?: string }) => {
        const { compositeKey: _omit, ...rest } = row;
        return rest;
      });
      resolve(items);
    };
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

export async function enqueueOfflineTransaction(pending: PendingOfflineTx): Promise<void> {
  await txPromise('pending_transactions', 'readwrite', (store) => store.put(pending));
  await txPromise('cached_transactions', 'readwrite', (store) =>
    store.put({
      ...pending.transaction,
      compositeKey: `${pending.shopId}::${pending.transaction.id}`,
    })
  );
}

export async function getPendingOfflineTransactions(shopId: string): Promise<PendingOfflineTx[]> {
  const db = await openDb();
  return new Promise<PendingOfflineTx[]>((resolve, reject) => {
    const tx = db.transaction('pending_transactions', 'readonly');
    const idx = tx.objectStore('pending_transactions').index('shopId');
    const req = idx.getAll(IDBKeyRange.only(shopId));
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

export async function removePendingOfflineTransaction(clientTxId: string): Promise<void> {
  await txPromise('pending_transactions', 'readwrite', (store) => store.delete(clientTxId));
}

export async function deductOfflineProductStock(
  shopId: string,
  deductions: { productId: string; qty: number }[]
): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('products', 'readwrite');
    const store = tx.objectStore('products');
    for (const d of deductions) {
      const key = `${shopId}::${d.productId}`;
      const getReq = store.get(key);
      getReq.onsuccess = () => {
        const existing = getReq.result as (Product & { compositeKey: string }) | undefined;
        if (existing) {
          existing.stock = Math.max(0, Number((existing.stock - d.qty).toFixed(3)));
          store.put(existing);
        }
      };
    }
    tx.oncomplete = () => {
      resolve();
      db.close();
    };
    tx.onerror = () => {
      reject(tx.error);
      db.close();
    };
  });
}
