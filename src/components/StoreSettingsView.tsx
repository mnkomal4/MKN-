import React, { useState } from 'react';
import { Settings, Save, CheckCircle2 } from 'lucide-react';
import type { PaymentMethod, Shop } from '../types/store';
import { MknLogo } from './MknLogo';

interface StoreSettingsViewProps {
  shop: Shop;
  onSaveSettings: (updates: Partial<Shop>) => Promise<void>;
}

const ALL_PAYMENT_METHODS: { id: PaymentMethod; label: string }[] = [
  { id: 'cash', label: 'Cash' },
  { id: 'upi_qr', label: 'UPI QR Code' },
  { id: 'upi', label: 'UPI ID' },
  { id: 'card', label: 'Card POS' },
  { id: 'other', label: 'Other' },
];

export const StoreSettingsView: React.FC<StoreSettingsViewProps> = ({
  shop,
  onSaveSettings,
}) => {
  const [name, setName] = useState(shop.name);
  const [tagline, setTagline] = useState(shop.tagline || '');
  const [address, setAddress] = useState(shop.address || '');
  const [phone, setPhone] = useState(shop.phone || '');
  const [gstNumber, setGstNumber] = useState(shop.gstNumber || '');
  const [defaultGstRate, setDefaultGstRate] = useState(String(shop.defaultGstRate ?? 0));
  const [defaultDiscountPercent, setDefaultDiscountPercent] = useState(
    String(shop.defaultDiscountPercent ?? 0)
  );
  const [upiId, setUpiId] = useState(shop.upiId || '');
  const [upiMerchantName, setUpiMerchantName] = useState(shop.upiMerchantName || shop.name);
  const [invoicePrefix, setInvoicePrefix] = useState(shop.invoicePrefix || 'MKN');
  const [invoiceFooter, setInvoiceFooter] = useState(
    shop.invoiceFooter || 'Thank you for shopping at MKN PROVISION STORE!'
  );
  const [adminPin, setAdminPin] = useState(shop.adminPin || '');
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>(
    shop.paymentMethods?.length ? shop.paymentMethods : ['cash', 'upi_qr', 'upi']
  );
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  const toggleMethod = (id: PaymentMethod) => {
    setPaymentMethods((prev) => {
      if (prev.includes(id)) {
        if (prev.length === 1) return prev; // Keep at least 1
        return prev.filter((m) => m !== id);
      }
      return [...prev, id];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedBanner(false);
    try {
      await onSaveSettings({
        name: name.trim(),
        tagline: tagline.trim(),
        address: address.trim(),
        phone: phone.trim(),
        gstNumber: gstNumber.trim(),
        defaultGstRate: Math.min(28, Math.max(0, Number(defaultGstRate) || 0)),
        defaultDiscountPercent: Math.min(90, Math.max(0, Number(defaultDiscountPercent) || 0)),
        upiId: upiId.trim(),
        upiMerchantName: upiMerchantName.trim(),
        invoicePrefix: invoicePrefix.trim().toUpperCase(),
        invoiceFooter: invoiceFooter.trim(),
        adminPin: adminPin.trim(),
        paymentMethods,
      });
      setSavedBanner(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="max-w-4xl space-y-4">
      <div className="bg-white border border-[#E2E8E1] rounded-xl p-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Settings className="w-5 h-5 text-[#0B5D3B]" />
          <div>
            <h1 className="text-lg font-display font-bold text-[#112218]">
              Store Configuration & Billing Rules
            </h1>
            <p className="text-xs text-[#4A5D50]">
              Customize store branding, UPI QR payee ID, GST defaults, and invoice formatting.
            </p>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0B5D3B] hover:bg-[#08472D] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </div>

      {savedBanner && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-xs text-[#065F46]">
          <CheckCircle2 className="w-4 h-4" />
          Store settings saved and synced across billing counters.
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div className="bg-white border border-[#E2E8E1] rounded-xl p-5 space-y-3.5">
          <div className="flex items-center gap-3 pb-2 border-b border-[#E2E8E1]">
            <MknLogo size={36} />
            <h2 className="text-sm font-display font-bold text-[#112218]">Store Identity</h2>
          </div>

          <div>
            <label className="block font-semibold mb-1">Shop Name *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#CBD5CB] rounded-lg"
            />
          </div>

          <div>
            <label className="block font-semibold mb-1">Store Tagline</label>
            <input
              type="text"
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              className="w-full px-3 py-2 border border-[#CBD5CB] rounded-lg"
            />
          </div>

          <div>
            <label className="block font-semibold mb-1">Store Address</label>
            <textarea
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 border border-[#CBD5CB] rounded-lg"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Contact Phone</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 font-mono border border-[#CBD5CB] rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">GSTIN</label>
              <input
                type="text"
                value={gstNumber}
                onChange={(e) => setGstNumber(e.target.value)}
                className="w-full px-3 py-2 font-mono border border-[#CBD5CB] rounded-lg"
              />
            </div>
          </div>
        </div>

        <div className="bg-white border border-[#E2E8E1] rounded-xl p-5 space-y-3.5">
          <h2 className="text-sm font-display font-bold text-[#112218] pb-2 border-b border-[#E2E8E1]">
            UPI, Tax, Invoice & Security
          </h2>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Store UPI ID *</label>
              <input
                type="text"
                required
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="mknprovision@upi"
                className="w-full px-3 py-2 font-mono border border-[#CBD5CB] rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">UPI Payee Name</label>
              <input
                type="text"
                value={upiMerchantName}
                onChange={(e) => setUpiMerchantName(e.target.value)}
                className="w-full px-3 py-2 border border-[#CBD5CB] rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">Default GST %</label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="28"
                value={defaultGstRate}
                onChange={(e) => setDefaultGstRate(e.target.value)}
                className="w-full px-3 py-2 font-mono border border-[#CBD5CB] rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Default Disc %</label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="90"
                value={defaultDiscountPercent}
                onChange={(e) => setDefaultDiscountPercent(e.target.value)}
                className="w-full px-3 py-2 font-mono border border-[#CBD5CB] rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Invoice Prefix</label>
              <input
                type="text"
                required
                maxLength={12}
                value={invoicePrefix}
                onChange={(e) => setInvoicePrefix(e.target.value)}
                className="w-full px-3 py-2 font-mono border border-[#CBD5CB] rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold mb-1">Receipt Footer Message</label>
            <input
              type="text"
              value={invoiceFooter}
              onChange={(e) => setInvoiceFooter(e.target.value)}
              className="w-full px-3 py-2 border border-[#CBD5CB] rounded-lg"
            />
          </div>

          <div>
            <label className="block font-semibold mb-1">
              Optional Admin Security PIN (locks Admin & Price tabs on shared counter)
            </label>
            <input
              type="password"
              maxLength={12}
              value={adminPin}
              onChange={(e) => setAdminPin(e.target.value)}
              placeholder="Leave blank to disable PIN prompt"
              className="w-full px-3 py-2 font-mono border border-[#CBD5CB] rounded-lg"
            />
          </div>

          <div className="space-y-1.5 pt-1">
            <label className="block font-semibold">Enabled Payment Methods</label>
            <div className="flex flex-wrap gap-2">
              {ALL_PAYMENT_METHODS.map((pm) => {
                const active = paymentMethods.includes(pm.id);
                return (
                  <button
                    key={pm.id}
                    type="button"
                    onClick={() => toggleMethod(pm.id)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                      active
                        ? 'bg-[#EDF5F0] border-[#0B5D3B] text-[#0B5D3B]'
                        : 'bg-[#F8FAF7] border-[#DCE5DC] text-[#4A5D50]'
                    }`}
                  >
                    {pm.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </form>
  );
};
