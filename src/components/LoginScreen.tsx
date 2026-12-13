import React, { useState } from 'react';
import { ShieldCheck, Store, LogIn, AlertCircle, Lock, LogOut } from 'lucide-react';
import { MknLogo } from './MknLogo';

interface LoginScreenProps {
  onGoogleSignIn: (mode: 'staff' | 'admin') => Promise<void>;
  loading: boolean;
  error: string | null;
  pendingState?: {
    type: 'uninvited' | 'disabled' | 'needs_verified_email';
    email: string;
  } | null;
  onSignOut: () => Promise<void>;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onGoogleSignIn,
  loading,
  error,
  pendingState,
  onSignOut,
}) => {
  const [loginMode, setLoginMode] = useState<'staff' | 'admin'>('staff');

  return (
    <div className="min-h-screen bg-[#F8FAF7] grid grid-cols-1 lg:grid-cols-12 items-stretch">
      {/* Left Brand Showcase */}
      <div className="lg:col-span-7 relative overflow-hidden bg-[#08472D] text-white flex flex-col justify-between p-8 lg:p-14 min-h-[340px] lg:min-h-screen">
        <img
          src="/src/assets/images/store_hero_banner_1797163855343.jpg"
          alt="MKN PROVISION STORE interior"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#062E1D] via-[#08472D]/75 to-[#062E1D]/60" />

        <div className="relative z-10 flex items-center gap-3.5">
          <MknLogo size={46} />
          <div>
            <span className="text-xl font-display font-bold tracking-tight block">
              MKN PROVISION STORE
            </span>
            <span className="text-xs text-[#D4AF37] tracking-wide">
              Smart Grocery Billing & Store Suite
            </span>
          </div>
        </div>

        <div className="relative z-10 max-w-xl space-y-6 my-8 lg:my-0">
          <h1 className="text-3xl lg:text-5xl font-display font-bold leading-tight text-balance">
            Fast counter billing, live barcode scanning, and resilient offline sync.
          </h1>
          <p className="text-sm lg:text-base text-white/80 leading-relaxed">
            Built for daily retail operations at MKN PROVISION STORE. Manage weight-based provisions,
            instant UPI QR verification, stock movements, and multi-store analytics from one counter.
          </p>

          <div className="grid grid-cols-3 gap-4 pt-4 border-t border-white/15">
            <div>
              <div className="text-lg font-display font-bold text-[#D4AF37] tabular-nums">1-Tap</div>
              <div className="text-xs text-white/75">Camera & QR Scan</div>
            </div>
            <div>
              <div className="text-lg font-display font-bold text-[#D4AF37] tabular-nums">IndexedDB</div>
              <div className="text-xs text-white/75">Offline Bill Queue</div>
            </div>
            <div>
              <div className="text-lg font-display font-bold text-[#D4AF37] tabular-nums">RBAC</div>
              <div className="text-xs text-white/75">Multi-Shop Isolation</div>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs text-white/65">
          MKN PROVISION STORE · Verified Cloud Firestore & Role-Protected POS
        </div>
      </div>

      {/* Right Authentication Panel */}
      <div className="lg:col-span-5 flex items-center justify-center p-6 sm:p-10 lg:p-14 bg-white">
        <div className="w-full max-w-md space-y-6">
          {pendingState ? (
            <div className="space-y-5">
              <div className="flex items-center gap-3">
                <MknLogo size={38} />
                <div>
                  <h2 className="text-xl font-display font-bold text-[#112218]">
                    {pendingState.type === 'disabled'
                      ? 'Account Disabled'
                      : pendingState.type === 'needs_verified_email'
                      ? 'Verified Email Required'
                      : 'Store Invitation Required'}
                  </h2>
                  {pendingState.email && (
                    <p className="text-xs text-[#4A5D50]">{pendingState.email}</p>
                  )}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#FDF9EE] border border-[#E8D8A6] text-sm text-[#4A3B12] space-y-2">
                {pendingState.type === 'disabled' ? (
                  <p>
                    Your staff access for this store has been paused by the Shop Administrator. Please
                    contact your store owner to reactivate your account.
                  </p>
                ) : pendingState.type === 'needs_verified_email' ? (
                  <p className="text-xs leading-relaxed">
                    Your Google session did not share a verified email address. Please sign in again
                    with Google and allow email access so we can verify your MKN PROVISION STORE role.
                  </p>
                ) : (
                  <>
                    <p className="font-medium">No active store membership found for this Google email.</p>
                    <p className="text-xs leading-relaxed">
                      Ask your MKN PROVISION STORE Admin (or Super Admin) to invite{' '}
                      <span className="font-mono font-medium">{pendingState.email}</span> from the Staff
                      Management tab, then sign in again.
                    </p>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={onSignOut}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-lg border border-[#D4DDD3] text-sm font-medium text-[#112218] hover:bg-[#F4F7F4] transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                {pendingState.type === 'needs_verified_email'
                  ? 'Sign Out & Sign In Again'
                  : 'Switch Google Account'}
              </button>
            </div>
          ) : (
            <>
              <div className="space-y-2">
                <h2 className="text-2xl font-display font-bold text-[#112218]">
                  Sign in to MKN PROVISION STORE
                </h2>
                <p className="text-sm text-[#4A5D50]">
                  Choose your counter role and authenticate with your verified Google account.
                </p>
              </div>

              {/* Segmented Staff vs Admin Login Mode */}
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#EFF4EE] rounded-lg border border-[#DCE5DC]">
                <button
                  type="button"
                  onClick={() => setLoginMode('staff')}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    loginMode === 'staff'
                      ? 'bg-white text-[#0B5D3B] border border-[#DCE5DC]'
                      : 'text-[#4A5D50] hover:text-[#112218]'
                  }`}
                >
                  <Store className="w-4 h-4" />
                  Cashier & Staff
                </button>
                <button
                  type="button"
                  onClick={() => setLoginMode('admin')}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    loginMode === 'admin'
                      ? 'bg-white text-[#0B5D3B] border border-[#DCE5DC]'
                      : 'text-[#4A5D50] hover:text-[#112218]'
                  }`}
                >
                  <ShieldCheck className="w-4 h-4" />
                  Admin & Super Admin
                </button>
              </div>

              <div className="p-4 rounded-xl bg-[#F8FAF7] border border-[#E2E8E1] space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#0B5D3B]">
                  {loginMode === 'admin' ? (
                    <>
                      <Lock className="w-3.5 h-3.5 text-[#B68D2C]" />
                      Admin & Store Management Access
                    </>
                  ) : (
                    <>
                      <Store className="w-3.5 h-3.5 text-[#0B5D3B]" />
                      Counter Billing & Barcode Scanning
                    </>
                  )}
                </div>
                <p className="text-xs text-[#4A5D50] leading-relaxed">
                  {loginMode === 'admin'
                    ? 'Full access to price updates, inventory restocks, staff permissions, store UPI settings, and multi-shop controls. Optionally protected by Shop Admin PIN.'
                    : 'Opens directly into the Smart Billing Counter with barcode scanner, +/- quantity controls, and cash/UPI checkout.'}
                </p>
              </div>

              {error && (
                <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="button"
                disabled={loading}
                onClick={() => onGoogleSignIn(loginMode)}
                className="w-full flex items-center justify-center gap-2.5 py-3.5 px-5 rounded-lg bg-[#0B5D3B] hover:bg-[#08472D] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                {loading
                  ? 'Verifying Credentials...'
                  : loginMode === 'admin'
                  ? 'Continue to Admin Login with Google'
                  : 'Continue to Billing Counter with Google'}
              </button>

              <div className="pt-4 border-t border-[#E2E8E1] space-y-2 text-xs text-[#4A5D50]">
                <p className="font-semibold text-[#112218]">Initial Admin Setup</p>
                <p className="leading-relaxed">
                  The store owner account automatically provisions{' '}
                  <span className="font-medium text-[#0B5D3B]">MKN PROVISION STORE</span> with sample
                  inventory and barcodes on first sign-in. Additional staff or store admins can be
                  invited anytime from Admin Dashboard.
                </p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
