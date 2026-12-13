import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import {
  ShoppingBag,
  Package,
  BarChart3,
  ShieldCheck,
  Settings,
  Building2,
  Receipt,
  Wifi,
  WifiOff,
  RefreshCw,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { auth, googleProvider, testConnection } from './lib/firebase';
import {
  bootstrapUserSession,
  bulkImportProducts,
  createAuditLog,
  createNewShop,
  deleteProduct,
  deleteShopInvite,
  inviteStaffMember,
  listAllShops,
  loadShopBundle,
  recordStockPurchase,
  saveProduct,
  syncPendingOfflineTransactions,
  updateMemberPermissions,
  updateShopSettings,
  updateShopSubscriptionAndStatus,
  verifyPendingPayment,
  completeBillingTransaction,
} from './lib/storeService';
import type {
  AppScreen,
  AuditLog,
  BarcodeMapping,
  Product,
  Shop,
  ShopInvite,
  ShopMember,
  StockMovement,
  Transaction,
  UserAccount,
} from './types/store';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginScreen } from './components/LoginScreen';
import { MknLogo } from './components/MknLogo';
import { BillingDashboard } from './components/BillingDashboard';
import { InventoryView } from './components/InventoryView';
import { AnalyticsView } from './components/AnalyticsView';
import { AdminDashboardView } from './components/AdminDashboardView';
import { StoreSettingsView } from './components/StoreSettingsView';
import { SuperAdminView } from './components/SuperAdminView';
import { TransactionsView } from './components/TransactionsView';

function MainApp() {
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [pendingState, setPendingState] = useState<{
    type: 'uninvited' | 'disabled' | 'needs_verified_email';
    email: string;
  } | null>(null);

  const [user, setUser] = useState<UserAccount | null>(null);
  const [activeShop, setActiveShop] = useState<Shop | null>(null);
  const [allShops, setAllShops] = useState<Shop[]>([]);

  const [products, setProducts] = useState<Product[]>([]);
  const [barcodes, setBarcodes] = useState<BarcodeMapping[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [members, setMembers] = useState<ShopMember[]>([]);
  const [invites, setInvites] = useState<ShopInvite[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  const [screen, setScreen] = useState<AppScreen>('billing');
  const [prefillBarcode, setPrefillBarcode] = useState<string | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [pendingOfflineCount, setPendingOfflineCount] = useState(0);
  const [syncingOffline, setSyncingOffline] = useState(false);
  const [syncBanner, setSyncBanner] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const loginModeIntentRef = useRef<'staff' | 'admin'>('staff');

  // Verify Firestore connectivity on boot
  useEffect(() => {
    testConnection();
  }, []);

  // Track real browser connectivity
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const refreshShopData = useCallback(
    async (shopId: string, account: UserAccount, onlineFlag: boolean) => {
      setDataLoading(true);
      try {
        const bundle = await loadShopBundle(shopId, account.role, onlineFlag);
        if (bundle.shop) setActiveShop(bundle.shop);
        setProducts(bundle.products);
        setBarcodes(bundle.barcodes);
        setTransactions(bundle.transactions);
        setStockMovements(bundle.stockMovements);
        setMembers(bundle.members);
        setInvites(bundle.invites);
        setAuditLogs(bundle.auditLogs);
        setPendingOfflineCount(bundle.pendingOfflineCount);

        if (account.role === 'super_admin' && onlineFlag) {
          const shopsList = await listAllShops();
          setAllShops(shopsList);
        }
      } finally {
        setDataLoading(false);
      }
    },
    []
  );

  // Automatic offline sync when internet returns
  const handleSyncOfflineQueue = useCallback(async () => {
    if (!activeShop || !user || !isOnline) return;
    setSyncingOffline(true);
    try {
      const res = await syncPendingOfflineTransactions(activeShop.id, user);
      if (res.syncedCount > 0 || res.skippedDuplicates > 0) {
        setSyncBanner(
          `Synced ${res.syncedCount} offline bill(s) to Cloud Firestore${
            res.skippedDuplicates > 0 ? ` (${res.skippedDuplicates} duplicates skipped)` : ''
          }.`
        );
      }
      await refreshShopData(activeShop.id, user, isOnline);
    } finally {
      setSyncingOffline(false);
    }
  }, [activeShop, user, isOnline, refreshShopData]);

  useEffect(() => {
    if (isOnline && pendingOfflineCount > 0 && activeShop && user) {
      handleSyncOfflineQueue();
    }
  }, [isOnline, pendingOfflineCount, activeShop?.id, user?.uid, handleSyncOfflineQueue]);

  // Auth Readiness Gate
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setUser(null);
        setActiveShop(null);
        setPendingState(null);
        setAuthReady(true);
        return;
      }

      setAuthLoading(true);
      setAuthError(null);
      try {
        const result = await bootstrapUserSession(fbUser);
        if (result.status === 'ready') {
          setPendingState(null);
          setUser(result.user);
          setActiveShop(result.shop);
          await refreshShopData(result.shop.id, result.user, navigator.onLine);
          if (
            loginModeIntentRef.current === 'admin' &&
            (result.user.role === 'shop_admin' || result.user.role === 'super_admin')
          ) {
            setScreen('admin');
          } else {
            setScreen('billing');
          }
        } else {
          setUser(null);
          setActiveShop(null);
          setPendingState({ type: result.status, email: result.email });
        }
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Unable to initialize store session.');
      } finally {
        setAuthLoading(false);
        setAuthReady(true);
      }
    });
    return unsub;
  }, [refreshShopData]);

  const handleGoogleSignIn = async (mode: 'staff' | 'admin') => {
    loginModeIntentRef.current = mode;
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in failed.');
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setUser(null);
    setActiveShop(null);
    setPendingState(null);
    setScreen('billing');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8FAF7] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <MknLogo size={48} />
          <p className="text-sm font-medium text-[#4A5D50]">
            Loading MKN PROVISION STORE...
          </p>
        </div>
      </div>
    );
  }

  if (!user || !activeShop) {
    return (
      <LoginScreen
        onGoogleSignIn={handleGoogleSignIn}
        loading={authLoading}
        error={authError}
        pendingState={pendingState}
        onSignOut={handleSignOut}
      />
    );
  }

  // Deactivated shop guard (non-super-admin)
  if (!activeShop.active && user.role !== 'super_admin') {
    return (
      <div className="min-h-screen bg-[#F8FAF7] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E2E8E1] rounded-xl p-6 space-y-4 text-center">
          <MknLogo size={44} className="mx-auto" />
          <h1 className="text-lg font-display font-bold text-[#112218]">
            Store Temporarily Paused
          </h1>
          <p className="text-xs text-[#4A5D50]">
            {activeShop.name} has been deactivated by the platform Super Admin. Please contact
            support to reactivate your store subscription.
          </p>
          <button
            type="button"
            onClick={handleSignOut}
            className="px-4 py-2 rounded-lg border border-[#CBD5CB] text-xs font-semibold cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  const isAdmin = user.role === 'shop_admin' || user.role === 'super_admin';
  const navItems: {
    id: AppScreen;
    label: string;
    icon: React.FC<{ className?: string }>;
    visible: boolean;
  }[] = [
    { id: 'billing', label: 'Billing Counter', icon: ShoppingBag, visible: true },
    { id: 'transactions', label: 'Invoices & Bills', icon: Receipt, visible: true },
    {
      id: 'inventory',
      label: 'Inventory & Barcodes',
      icon: Package,
      visible: isAdmin || user.permissions.canManageInventory,
    },
    {
      id: 'analytics',
      label: 'Sales Analytics',
      icon: BarChart3,
      visible: isAdmin || user.permissions.canViewReports,
    },
    { id: 'admin', label: 'Admin Dashboard', icon: ShieldCheck, visible: isAdmin },
    { id: 'settings', label: 'Store Settings', icon: Settings, visible: isAdmin },
    {
      id: 'super_admin',
      label: 'Super Admin',
      icon: Building2,
      visible: user.role === 'super_admin',
    },
  ];

  const handleCompleteSale = async (
    txDraft: Omit<Transaction, 'createdAt' | 'updatedAt'>
  ): Promise<Transaction> => {
    const res = await completeBillingTransaction({
      shop: activeShop,
      cashier: user,
      products,
      txDraft,
      isOnline,
    });
    if (res.queuedOffline) {
      setPendingOfflineCount((c) => c + 1);
      setSyncBanner(
        `Saved offline bill ${res.transaction.invoiceNumber} to IndexedDB. It will sync automatically when internet returns.`
      );
    }
    await refreshShopData(activeShop.id, user, isOnline);
    return res.transaction;
  };

  return (
    <div className="min-h-screen bg-[#F8FAF7] text-[#112218] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-[#E2E8E1] z-30">
        <div className="px-5 py-4 border-b border-[#E2E8E1] flex items-center gap-3">
          <MknLogo size={38} />
          <div className="min-w-0">
            <div className="text-sm font-display font-bold text-[#0B5D3B] truncate">
              MKN PROVISION STORE
            </div>
            <div className="text-[11px] text-[#4A5D50] truncate">{activeShop.name}</div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems
            .filter((n) => n.visible)
            .map((item) => {
              const Icon = item.icon;
              const active = screen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setScreen(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#0B5D3B] text-white'
                      : 'text-[#4A5D50] hover:bg-[#EFF4EE] hover:text-[#112218]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
        </nav>

        <div className="p-4 border-t border-[#E2E8E1] space-y-3 text-xs">
          <div className="space-y-0.5">
            <div className="font-semibold text-[#112218] truncate">{user.displayName}</div>
            <div className="text-[11px] text-[#4A5D50] truncate">
              {user.role.replace('_', ' ')} · {user.email}
            </div>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg border border-[#DCE5DC] text-[#4A5D50] hover:text-[#112218] hover:bg-[#F8FAF7] font-semibold cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[82vw] bg-white h-full flex flex-col z-10 border-r border-[#E2E8E1]">
            <div className="px-4 py-3.5 border-b border-[#E2E8E1] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <MknLogo size={34} />
                <span className="text-sm font-display font-bold text-[#0B5D3B]">
                  MKN PROVISION STORE
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-[#4A5D50]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems
                .filter((n) => n.visible)
                .map((item) => {
                  const Icon = item.icon;
                  const active = screen === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setScreen(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        active ? 'bg-[#0B5D3B] text-white' : 'text-[#4A5D50]'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
            </nav>
            <div className="p-4 border-t border-[#E2E8E1]">
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg border border-[#DCE5DC] text-xs font-semibold"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Compact Top Workspace Header */}
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-xs border-b border-[#E2E8E1] px-4 lg:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 -ml-1 rounded-lg text-[#112218] hover:bg-[#EFF4EE]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-[#4A5D50] min-w-0">
              <span className="font-display font-bold text-[#0B5D3B] truncate">
                {activeShop.name}
              </span>
              <span aria-hidden="true">/</span>
              <span className="font-medium text-[#112218] whitespace-nowrap">
                {navItems.find((n) => n.id === screen)?.label}
              </span>
            </div>
          </div>

          {/* Connectivity & Offline Sync Indicator + Refresh */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border ${
                isOnline
                  ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#0B5D3B]'
                  : 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
              }`}
            >
              {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              <span className="whitespace-nowrap">
                {isOnline ? 'Online' : 'Offline Mode'}
              </span>
            </div>

            {pendingOfflineCount > 0 && (
              <button
                type="button"
                disabled={!isOnline || syncingOffline}
                onClick={handleSyncOfflineQueue}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-[#B68D2C] text-white text-xs font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap tabular-nums"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingOffline ? 'animate-spin' : ''}`} />
                Sync {pendingOfflineCount} Pending
              </button>
            )}

            <button
              type="button"
              onClick={() => refreshShopData(activeShop.id, user, isOnline)}
              disabled={dataLoading}
              title="Refresh store data"
              className="p-2 rounded-lg border border-[#DCE5DC] text-[#4A5D50] hover:text-[#0B5D3B] hover:bg-[#F8FAF7] cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${dataLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </header>

        {syncBanner && (
          <div className="mx-4 lg:mx-6 mt-3 px-4 py-2.5 rounded-lg bg-[#FDF9EE] border border-[#E8D8A6] text-xs text-[#4A3B12] flex items-center justify-between">
            <span>{syncBanner}</span>
            <button
              type="button"
              onClick={() => setSyncBanner(null)}
              className="underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {screen === 'billing' && (
            <BillingDashboard
              shop={activeShop}
              user={user}
              products={products}
              transactions={transactions}
              isOnline={isOnline}
              onCompleteSale={handleCompleteSale}
              onQuickAddProduct={(code) => {
                setPrefillBarcode(code || null);
                setScreen('inventory');
              }}
              onOpenTransactionsHistory={() => setScreen('transactions')}
            />
          )}

          {screen === 'transactions' && (
            <TransactionsView
              shop={activeShop}
              transactions={transactions}
              isOnline={isOnline}
              onVerifyPayment={async (txId, status, upiRef) => {
                await verifyPendingPayment(activeShop.id, txId, status, upiRef, user);
                await refreshShopData(activeShop.id, user, isOnline);
              }}
            />
          )}

          {screen === 'inventory' && (
            <InventoryView
              shop={activeShop}
              user={user}
              products={products}
              barcodes={barcodes}
              stockMovements={stockMovements}
              prefillBarcode={prefillBarcode}
              onClearPrefillBarcode={() => setPrefillBarcode(null)}
              onSaveProduct={async (productData, isNew) => {
                await saveProduct({
                  shopId: activeShop.id,
                  product: productData,
                  isNew,
                  existingBarcodes: barcodes,
                  actor: user,
                });
                await refreshShopData(activeShop.id, user, isOnline);
              }}
              onDeleteProduct={async (product) => {
                await deleteProduct(activeShop.id, product, user);
                await refreshShopData(activeShop.id, user, isOnline);
              }}
              onRecordStockMovement={async (params) => {
                await recordStockPurchase({
                  shopId: activeShop.id,
                  ...params,
                  actor: user,
                });
                await refreshShopData(activeShop.id, user, isOnline);
              }}
              onBulkImport={async (rows) => {
                const res = await bulkImportProducts({
                  shopId: activeShop.id,
                  rows,
                  existingBarcodes: barcodes,
                  actor: user,
                });
                await refreshShopData(activeShop.id, user, isOnline);
                return res;
              }}
            />
          )}

          {screen === 'analytics' && (
            <AnalyticsView
              shop={activeShop}
              products={products}
              transactions={transactions}
              stockMovements={stockMovements}
            />
          )}

          {screen === 'admin' && isAdmin && (
            <AdminDashboardView
              shop={activeShop}
              user={user}
              products={products}
              members={members}
              invites={invites}
              transactions={transactions}
              auditLogs={auditLogs}
              onQuickUpdatePrice={async (product, newSellingPrice, newPurchasePrice) => {
                await saveProduct({
                  shopId: activeShop.id,
                  product: {
                    ...product,
                    sellingPrice: newSellingPrice,
                    purchasePrice: newPurchasePrice,
                  },
                  isNew: false,
                  existingBarcodes: barcodes,
                  actor: user,
                });
                await createAuditLog(
                  activeShop.id,
                  user,
                  'PRICE_UPDATED',
                  'product',
                  product.id,
                  `${product.name}: Selling Rs.${product.sellingPrice} -> Rs.${newSellingPrice}`
                );
                await refreshShopData(activeShop.id, user, isOnline);
              }}
              onInviteStaff={async (params) => {
                await inviteStaffMember({
                  shopId: activeShop.id,
                  ...params,
                  actor: user,
                });
                await refreshShopData(activeShop.id, user, isOnline);
              }}
              onUpdateMember={async (member, role, permissions, active) => {
                await updateMemberPermissions({
                  shopId: activeShop.id,
                  member,
                  role,
                  permissions,
                  active,
                  actor: user,
                });
                await refreshShopData(activeShop.id, user, isOnline);
              }}
              onRevokeInvite={async (email) => {
                await deleteShopInvite(activeShop.id, email, user);
                await refreshShopData(activeShop.id, user, isOnline);
              }}
            />
          )}

          {screen === 'settings' && isAdmin && (
            <StoreSettingsView
              shop={activeShop}
              onSaveSettings={async (updates) => {
                await updateShopSettings(activeShop.id, updates, user);
                await refreshShopData(activeShop.id, user, isOnline);
              }}
            />
          )}

          {screen === 'super_admin' && user.role === 'super_admin' && (
            <SuperAdminView
              shops={allShops}
              activeShopId={activeShop.id}
              onSwitchShop={async (shopId) => {
                await refreshShopData(shopId, user, isOnline);
                setScreen('billing');
              }}
              onCreateShop={async (params) => {
                const created = await createNewShop({ ...params, actor: user });
                await refreshShopData(created.id, user, isOnline);
              }}
              onUpdateShopStatus={async (shopId, updates) => {
                await updateShopSubscriptionAndStatus(shopId, updates);
                const shopsList = await listAllShops();
                setAllShops(shopsList);
                if (shopId === activeShop.id) {
                  await refreshShopData(shopId, user, isOnline);
                }
              }}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
