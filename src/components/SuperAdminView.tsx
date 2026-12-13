import React, { useState } from 'react';
import { Building2, Plus, Power, ArrowRightLeft, X } from 'lucide-react';
import type { Shop, SubscriptionPlan, SubscriptionStatus } from '../types/store';

interface SuperAdminViewProps {
  shops: Shop[];
  activeShopId: string;
  onSwitchShop: (shopId: string) => void;
  onCreateShop: (params: {
    name: string;
    ownerEmail: string;
    ownerName: string;
    upiId: string;
    address: string;
    phone: string;
    invoicePrefix: string;
    subscriptionPlan: SubscriptionPlan;
  }) => Promise<void>;
  onUpdateShopStatus: (
    shopId: string,
    updates: {
      active: boolean;
      subscriptionPlan: SubscriptionPlan;
      subscriptionStatus: SubscriptionStatus;
    }
  ) => Promise<void>;
}

export const SuperAdminView: React.FC<SuperAdminViewProps> = ({
  shops,
  activeShopId,
  onSwitchShop,
  onCreateShop,
  onUpdateShopStatus,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [upiId, setUpiId] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [invoicePrefix, setInvoicePrefix] = useState('STR');
  const [plan, setPlan] = useState<SubscriptionPlan>('pro');
  const [creating, setCreating] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await onCreateShop({
        name,
        ownerEmail,
        ownerName,
        upiId,
        address,
        phone,
        invoicePrefix,
        subscriptionPlan: plan,
      });
      setModalOpen(false);
      setName('');
      setOwnerEmail('');
      setOwnerName('');
      setUpiId('');
      setAddress('');
      setPhone('');
    } finally {
      setCreating(false);
    }
  };

  const activeCount = shops.filter((s) => s.active).length;

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#E2E8E1] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Building2 className="w-5 h-5 text-[#0B5D3B]" />
          <div>
            <h1 className="text-lg font-display font-bold text-[#112218]">
              Super Admin Multi-Shop Platform
            </h1>
            <p className="text-xs text-[#4A5D50]">
              Create isolated stores, assign store owners, and manage subscriptions across outlets.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0B5D3B] hover:bg-[#08472D] text-white text-xs font-semibold cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Create New Store
        </button>
      </div>

      {/* Platform Summary */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-white border border-[#E2E8E1] rounded-xl p-4">
          <div className="text-xs text-[#4A5D50]">Registered Stores</div>
          <div className="text-2xl font-display font-bold text-[#112218] tabular-nums mt-1">
            {shops.length}
          </div>
        </div>
        <div className="bg-white border border-[#E2E8E1] rounded-xl p-4">
          <div className="text-xs text-[#4A5D50]">Active Stores</div>
          <div className="text-2xl font-display font-bold text-[#0B5D3B] tabular-nums mt-1">
            {activeCount}
          </div>
        </div>
        <div className="bg-white border border-[#E2E8E1] rounded-xl p-4">
          <div className="text-xs text-[#4A5D50]">Suspended / Inactive</div>
          <div className="text-2xl font-display font-bold text-[#B91C1C] tabular-nums mt-1">
            {shops.length - activeCount}
          </div>
        </div>
      </div>

      {/* Store Directory Table */}
      <div className="bg-white border border-[#E2E8E1] rounded-xl p-4 overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#E2E8E1] text-[#4A5D50]">
              <th className="py-2.5 px-3 font-semibold">Store Name</th>
              <th className="py-2.5 px-3 font-semibold">Owner Email</th>
              <th className="py-2.5 px-3 font-semibold">Plan</th>
              <th className="py-2.5 px-3 font-semibold">Subscription</th>
              <th className="py-2.5 px-3 font-semibold">Status</th>
              <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F5F1]">
            {shops.map((s) => {
              const isCurrent = s.id === activeShopId;
              return (
                <tr key={s.id} className={isCurrent ? 'bg-[#F8FAF7]' : ''}>
                  <td className="py-3 px-3">
                    <div className="font-semibold text-[#112218]">{s.name}</div>
                    <div className="text-[11px] font-mono text-[#4A5D50]">
                      {s.id} · Prefix {s.invoicePrefix}
                    </div>
                  </td>
                  <td className="py-3 px-3 font-mono text-[#4A5D50]">{s.ownerEmail}</td>
                  <td className="py-3 px-3">
                    <select
                      value={s.subscriptionPlan}
                      onChange={(e) =>
                        onUpdateShopStatus(s.id, {
                          active: s.active,
                          subscriptionPlan: e.target.value as SubscriptionPlan,
                          subscriptionStatus: s.subscriptionStatus,
                        })
                      }
                      className="px-2 py-1 border border-[#DCE5DC] rounded bg-white font-mono uppercase text-[11px]"
                    >
                      <option value="starter">Starter</option>
                      <option value="pro">Pro</option>
                      <option value="enterprise">Enterprise</option>
                    </select>
                  </td>
                  <td className="py-3 px-3">
                    <select
                      value={s.subscriptionStatus}
                      onChange={(e) =>
                        onUpdateShopStatus(s.id, {
                          active: s.active,
                          subscriptionPlan: s.subscriptionPlan,
                          subscriptionStatus: e.target.value as SubscriptionStatus,
                        })
                      }
                      className="px-2 py-1 border border-[#DCE5DC] rounded bg-white font-mono uppercase text-[11px]"
                    >
                      <option value="active">Active</option>
                      <option value="trial">Trial</option>
                      <option value="suspended">Suspended</option>
                    </select>
                  </td>
                  <td className="py-3 px-3 font-semibold">
                    {s.active ? (
                      <span className="text-[#0B5D3B]">Active</span>
                    ) : (
                      <span className="text-[#B91C1C]">Deactivated</span>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right whitespace-nowrap space-x-2">
                    <button
                      type="button"
                      onClick={() => onSwitchShop(s.id)}
                      disabled={isCurrent}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#DCE5DC] text-[#112218] hover:border-[#0B5D3B] disabled:opacity-45 font-semibold cursor-pointer"
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5" />
                      {isCurrent ? 'Selected' : 'Inspect Store'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateShopStatus(s.id, {
                          active: !s.active,
                          subscriptionPlan: s.subscriptionPlan,
                          subscriptionStatus: s.subscriptionStatus,
                        })
                      }
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded border font-semibold cursor-pointer ${
                        s.active
                          ? 'border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2]'
                          : 'border-[#A7F3D0] text-[#0B5D3B] hover:bg-[#ECFDF5]'
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" />
                      {s.active ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Create New Shop Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreate}
            className="bg-white border border-[#E2E8E1] rounded-xl max-w-md w-full p-5 space-y-3.5 text-xs"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-display font-bold text-[#112218]">
                Create Isolated Store Tenant
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-[#4A5D50] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block font-semibold mb-1">Store Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. MKN Fresh Mart — Indiranagar"
                className="w-full px-3 py-2 border border-[#CBD5CB] rounded-lg text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Owner Name *</label>
                <input
                  type="text"
                  required
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  className="w-full px-3 py-2 border border-[#CBD5CB] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Owner Google Email *</label>
                <input
                  type="email"
                  required
                  value={ownerEmail}
                  onChange={(e) => setOwnerEmail(e.target.value)}
                  className="w-full px-3 py-2 border border-[#CBD5CB] rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Store UPI ID</label>
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="store@upi"
                  className="w-full px-3 py-2 font-mono border border-[#CBD5CB] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Invoice Prefix</label>
                <input
                  type="text"
                  required
                  maxLength={10}
                  value={invoicePrefix}
                  onChange={(e) => setInvoicePrefix(e.target.value)}
                  className="w-full px-3 py-2 font-mono border border-[#CBD5CB] rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Phone</label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-2 font-mono border border-[#CBD5CB] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Plan</label>
                <select
                  value={plan}
                  onChange={(e) => setPlan(e.target.value as SubscriptionPlan)}
                  className="w-full px-3 py-2 border border-[#CBD5CB] rounded-lg bg-white"
                >
                  <option value="starter">Starter</option>
                  <option value="pro">Pro</option>
                  <option value="enterprise">Enterprise</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block font-semibold mb-1">Address</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3 py-2 border border-[#CBD5CB] rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 border border-[#CBD5CB] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="px-4 py-2 bg-[#0B5D3B] text-white font-semibold rounded-lg cursor-pointer"
              >
                {creating ? 'Provisioning...' : 'Create Store'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
