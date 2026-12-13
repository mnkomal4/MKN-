import React, { useMemo, useState } from 'react';
import {
  Shield,
  Users,
  IndianRupee,
  ClipboardList,
  UserPlus,
  Check,
  Trash2,
  Lock,
} from 'lucide-react';
import type {
  AuditLog,
  Product,
  Shop,
  ShopInvite,
  ShopMember,
  Transaction,
  UserAccount,
  UserPermissions,
} from '../types/store';
import { DEFAULT_STAFF_PERMISSIONS, FULL_ADMIN_PERMISSIONS } from '../types/store';
import { formatCurrency } from '../lib/firebase';

interface AdminDashboardViewProps {
  shop: Shop;
  user: UserAccount;
  products: Product[];
  members: ShopMember[];
  invites: ShopInvite[];
  transactions: Transaction[];
  auditLogs: AuditLog[];
  onQuickUpdatePrice: (product: Product, newSellingPrice: number, newPurchasePrice: number) => Promise<void>;
  onInviteStaff: (params: {
    email: string;
    displayName: string;
    role: 'shop_admin' | 'staff';
    permissions: UserPermissions;
  }) => Promise<void>;
  onUpdateMember: (
    member: ShopMember,
    role: 'shop_admin' | 'staff',
    permissions: UserPermissions,
    active: boolean
  ) => Promise<void>;
  onRevokeInvite: (email: string) => Promise<void>;
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  shop,
  user,
  products,
  members,
  invites,
  transactions,
  auditLogs,
  onQuickUpdatePrice,
  onInviteStaff,
  onUpdateMember,
  onRevokeInvite,
}) => {
  const [pinInput, setPinInput] = useState('');
  const [pinUnlocked, setPinUnlocked] = useState(!shop.adminPin);
  const [pinError, setPinError] = useState(false);

  const [tab, setTab] = useState<'prices' | 'staff' | 'audit'>('prices');
  const [priceDrafts, setPriceDrafts] = useState<
    Record<string, { selling: string; purchase: string }>
  >({});
  const [savingPriceId, setSavingPriceId] = useState<string | null>(null);
  const [priceNotice, setPriceNotice] = useState<string | null>(null);

  // Staff Invite Form
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<'shop_admin' | 'staff'>('staff');
  const [invitePerms, setInvitePerms] = useState<UserPermissions>(DEFAULT_STAFF_PERMISSIONS);
  const [inviting, setInviting] = useState(false);

  const staffSalesMap = useMemo(() => {
    const map = new Map<string, { bills: number; total: number }>();
    for (const tx of transactions) {
      if (tx.paymentStatus !== 'paid') continue;
      const cur = map.get(tx.cashierUid) || { bills: 0, total: 0 };
      cur.bills += 1;
      cur.total += tx.grandTotal;
      map.set(tx.cashierUid, cur);
    }
    return map;
  }, [transactions]);

  if (!pinUnlocked && shop.adminPin) {
    return (
      <div className="max-w-md mx-auto mt-10 bg-white border border-[#E2E8E1] rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-3 text-[#0B5D3B]">
          <Lock className="w-6 h-6" />
          <div>
            <h2 className="text-lg font-display font-bold text-[#112218]">Admin Security PIN</h2>
            <p className="text-xs text-[#4A5D50]">
              Enter your store Admin PIN to access price edits, staff permissions, and audit logs.
            </p>
          </div>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (pinInput.trim() === shop.adminPin) {
              setPinUnlocked(true);
              setPinError(false);
            } else {
              setPinError(true);
            }
          }}
          className="space-y-3"
        >
          <input
            type="password"
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value)}
            placeholder="Enter Admin PIN"
            className="w-full px-3.5 py-2.5 text-sm font-mono border border-[#CBD5CB] rounded-lg"
          />
          {pinError && <p className="text-xs text-[#B91C1C]">Incorrect Admin PIN. Try again.</p>}
          <button
            type="submit"
            className="w-full py-2.5 bg-[#0B5D3B] text-white text-sm font-semibold rounded-lg cursor-pointer"
          >
            Unlock Admin Controls
          </button>
        </form>
      </div>
    );
  }

  const handleSavePrice = async (p: Product) => {
    const draft = priceDrafts[p.id];
    const nextSell = draft ? Number(draft.selling) : p.sellingPrice;
    const nextBuy = draft ? Number(draft.purchase) : p.purchasePrice;
    if (!Number.isFinite(nextSell) || nextSell < 0) return;

    setSavingPriceId(p.id);
    try {
      await onQuickUpdatePrice(p, nextSell, nextBuy);
      setPriceNotice(
        `Updated ${p.name} to ${formatCurrency(nextSell)}/${p.unit}. Future bills will use this price while past bills remain intact.`
      );
    } finally {
      setSavingPriceId(null);
    }
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setInviting(true);
    try {
      await onInviteStaff({
        email: inviteEmail.trim().toLowerCase(),
        displayName: inviteName.trim() || inviteEmail.split('@')[0],
        role: inviteRole,
        permissions: inviteRole === 'shop_admin' ? FULL_ADMIN_PERMISSIONS : invitePerms,
      });
      setInviteEmail('');
      setInviteName('');
    } finally {
      setInviting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white border border-[#E2E8E1] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Shield className="w-5 h-5 text-[#0B5D3B]" />
          <div>
            <h1 className="text-lg font-display font-bold text-[#112218]">
              Shop Admin Control Center · {shop.name}
            </h1>
            <p className="text-xs text-[#4A5D50]">
              Instant price updates, role-based staff permissions, and immutable store audit trail.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#EFF4EE] rounded-lg border border-[#DCE5DC]">
          <button
            type="button"
            onClick={() => setTab('prices')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
              tab === 'prices' ? 'bg-white text-[#0B5D3B]' : 'text-[#4A5D50]'
            }`}
          >
            <IndianRupee className="w-3.5 h-3.5" />
            Price Manager
          </button>
          <button
            type="button"
            onClick={() => setTab('staff')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
              tab === 'staff' ? 'bg-white text-[#0B5D3B]' : 'text-[#4A5D50]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Staff ({members.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
              tab === 'audit' ? 'bg-white text-[#0B5D3B]' : 'text-[#4A5D50]'
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5" />
            Audit Logs
          </button>
        </div>
      </div>

      {/* Price Management Tab */}
      {tab === 'prices' && (
        <div className="bg-white border border-[#E2E8E1] rounded-xl p-4 space-y-3">
          {priceNotice && (
            <div className="p-3 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-xs text-[#065F46] flex items-center justify-between">
              <span>{priceNotice}</span>
              <button
                type="button"
                onClick={() => setPriceNotice(null)}
                className="underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E2E8E1] text-[#4A5D50]">
                  <th className="py-2.5 px-3 font-semibold">Product</th>
                  <th className="py-2.5 px-3 font-semibold">Unit</th>
                  <th className="py-2.5 px-3 font-semibold">Purchase Price (₹)</th>
                  <th className="py-2.5 px-3 font-semibold">Selling Price (₹)</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Margin</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F1] tabular-nums">
                {products.map((p) => {
                  const draft = priceDrafts[p.id] || {
                    selling: String(p.sellingPrice),
                    purchase: String(p.purchasePrice),
                  };
                  const sellNum = Number(draft.selling) || 0;
                  const buyNum = Number(draft.purchase) || 0;
                  const dirty =
                    sellNum !== p.sellingPrice || buyNum !== p.purchasePrice;

                  return (
                    <tr key={p.id}>
                      <td className="py-2.5 px-3 font-semibold text-[#112218]">{p.name}</td>
                      <td className="py-2.5 px-3 font-mono text-[#4A5D50]">{p.unit}</td>
                      <td className="py-2.5 px-3">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={draft.purchase}
                          onChange={(e) =>
                            setPriceDrafts((prev) => ({
                              ...prev,
                              [p.id]: { ...draft, purchase: e.target.value },
                            }))
                          }
                          className="w-28 px-2.5 py-1.5 font-mono bg-[#F8FAF7] border border-[#CBD5CB] rounded-md"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={draft.selling}
                          onChange={(e) =>
                            setPriceDrafts((prev) => ({
                              ...prev,
                              [p.id]: { ...draft, selling: e.target.value },
                            }))
                          }
                          className="w-28 px-2.5 py-1.5 font-mono font-bold text-[#0B5D3B] bg-[#F8FAF7] border border-[#CBD5CB] rounded-md"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-[#4A5D50]">
                        {formatCurrency(sellNum - buyNum)}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          disabled={!dirty || savingPriceId === p.id}
                          onClick={() => handleSavePrice(p)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-[#0B5D3B] text-white font-semibold disabled:opacity-35 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          {savingPriceId === p.id ? 'Saving...' : 'Apply'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Staff Management Tab */}
      {tab === 'staff' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Invite Form */}
          <form
            onSubmit={handleInviteSubmit}
            className="lg:col-span-4 bg-white border border-[#E2E8E1] rounded-xl p-5 space-y-4 text-xs"
          >
            <div className="flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[#0B5D3B]" />
              <h2 className="text-sm font-display font-bold text-[#112218]">
                Add Staff / Cashier Account
              </h2>
            </div>

            <div>
              <label className="block font-semibold mb-1">Google Email Address *</label>
              <input
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="cashier@example.com"
                className="w-full px-3 py-2 border border-[#CBD5CB] rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={inviteName}
                onChange={(e) => setInviteName(e.target.value)}
                placeholder="Ramesh Kumar"
                className="w-full px-3 py-2 border border-[#CBD5CB] rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold mb-1">Role</label>
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as 'shop_admin' | 'staff')}
                className="w-full px-3 py-2 border border-[#CBD5CB] rounded-lg bg-white"
              >
                <option value="staff">Counter Staff (Billing & Scanning)</option>
                <option value="shop_admin">Shop Admin (Full Store Access)</option>
              </select>
            </div>

            {inviteRole === 'staff' && (
              <div className="space-y-2 pt-2 border-t border-[#E2E8E1]">
                <div className="font-semibold text-[#112218]">Staff Permissions</div>
                {[
                  { key: 'canBill', label: 'Create bills & scan products' },
                  { key: 'canApplyDiscount', label: 'Apply bill discounts' },
                  { key: 'canViewReports', label: 'View sales reports' },
                  { key: 'canManageInventory', label: 'Manage stock entries' },
                ].map((perm) => (
                  <label key={perm.key} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={invitePerms[perm.key as keyof UserPermissions]}
                      onChange={(e) =>
                        setInvitePerms((prev) => ({
                          ...prev,
                          [perm.key]: e.target.checked,
                        }))
                      }
                      className="w-4 h-4 accent-[#0B5D3B]"
                    />
                    <span>{perm.label}</span>
                  </label>
                ))}
                <p className="text-[11px] text-[#4A5D50]">
                  Price modifications are strictly restricted to Admin accounts.
                </p>
              </div>
            )}

            <button
              type="submit"
              disabled={inviting}
              className="w-full py-2.5 bg-[#0B5D3B] text-white font-semibold rounded-lg cursor-pointer"
            >
              {inviting ? 'Sending Invite...' : 'Authorize & Invite User'}
            </button>
          </form>

          {/* Active Members & Pending Invites */}
          <div className="lg:col-span-8 space-y-4">
            <div className="bg-white border border-[#E2E8E1] rounded-xl p-4 space-y-3">
              <h2 className="text-sm font-display font-bold text-[#112218]">
                Active Store Team & Sales Activity
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#E2E8E1] text-[#4A5D50]">
                      <th className="py-2 px-2 font-semibold">Member</th>
                      <th className="py-2 px-2 font-semibold">Role</th>
                      <th className="py-2 px-2 font-semibold text-right">Bills</th>
                      <th className="py-2 px-2 font-semibold text-right">Billed Total</th>
                      <th className="py-2 px-2 font-semibold text-right">Status / Control</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F1] tabular-nums">
                    {members.map((m) => {
                      const stats = staffSalesMap.get(m.uid) || { bills: 0, total: 0 };
                      const isSelf = m.uid === user.uid;
                      return (
                        <tr key={m.uid}>
                          <td className="py-2.5 px-2">
                            <div className="font-semibold text-[#112218]">{m.displayName}</div>
                            <div className="text-[11px] text-[#4A5D50]">{m.email}</div>
                          </td>
                          <td className="py-2.5 px-2 font-mono uppercase text-[11px]">
                            {m.role.replace('_', ' ')}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono">{stats.bills}</td>
                          <td className="py-2.5 px-2 text-right font-mono font-semibold text-[#0B5D3B]">
                            {formatCurrency(stats.total)}
                          </td>
                          <td className="py-2.5 px-2 text-right">
                            {isSelf || m.role === 'super_admin' ? (
                              <span className="text-[#0B5D3B] font-semibold">Owner / Active</span>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateMember(
                                    m,
                                    m.role === 'shop_admin' ? 'shop_admin' : 'staff',
                                    m.permissions,
                                    !m.active
                                  )
                                }
                                className={`px-2.5 py-1 rounded border text-[11px] font-semibold cursor-pointer ${
                                  m.active
                                    ? 'border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2]'
                                    : 'border-[#A7F3D0] text-[#0B5D3B] hover:bg-[#ECFDF5]'
                                }`}
                              >
                                {m.active ? 'Disable Access' : 'Re-activate'}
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

            {invites.length > 0 && (
              <div className="bg-white border border-[#E2E8E1] rounded-xl p-4 space-y-2.5">
                <h3 className="text-xs font-semibold text-[#4A5D50]">Invited Accounts</h3>
                <div className="divide-y divide-[#F1F5F1] text-xs">
                  {invites.map((inv) => (
                    <div key={inv.email} className="py-2 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-[#112218]">{inv.displayName}</span>
                        <span className="text-[#4A5D50] ml-2 font-mono">{inv.email}</span>
                        <span className="ml-2 text-[#B68D2C] uppercase font-mono text-[10px]">
                          · {inv.role} · {inv.status}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRevokeInvite(inv.email)}
                        className="p-1.5 text-[#B91C1C] hover:bg-[#FEF2F2] rounded cursor-pointer"
                        title="Revoke invite"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Audit Logs Tab */}
      {tab === 'audit' && (
        <div className="bg-white border border-[#E2E8E1] rounded-xl p-4 overflow-x-auto">
          {auditLogs.length === 0 ? (
            <p className="text-xs text-[#4A5D50] py-8 text-center">No audit events recorded yet.</p>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E2E8E1] text-[#4A5D50]">
                  <th className="py-2 px-3 font-semibold">Action</th>
                  <th className="py-2 px-3 font-semibold">Actor</th>
                  <th className="py-2 px-3 font-semibold">Target</th>
                  <th className="py-2 px-3 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F1]">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2 px-3 font-mono font-semibold text-[#0B5D3B]">
                      {log.action}
                    </td>
                    <td className="py-2 px-3 text-[#112218]">
                      {log.actorName} ({log.actorRole})
                    </td>
                    <td className="py-2 px-3 font-mono text-[#4A5D50]">{log.targetType}</td>
                    <td className="py-2 px-3 text-[#4A5D50]">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
};
