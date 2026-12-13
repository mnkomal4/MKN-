import React from 'react';
import { Package, Wheat, Droplets, Flame, Coffee, Cookie, ShoppingBasket } from 'lucide-react';

interface MknLogoProps {
  size?: number;
  className?: string;
}

export const MknLogo: React.FC<MknLogoProps> = ({ size = 40, className = '' }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="MKN Provision Store Emblem"
    >
      <rect x="2" y="2" width="60" height="60" rx="14" fill="#0B5D3B" />
      <rect x="6" y="6" width="52" height="52" rx="11" stroke="#D4AF37" strokeWidth="1.5" strokeOpacity="0.85" />
      {/* Botanical grain arc */}
      <path
        d="M20 44C20 34 25 22 32 16C39 22 44 34 44 44"
        stroke="#D4AF37"
        strokeWidth="2"
        strokeLinecap="round"
        strokeOpacity="0.45"
      />
      {/* Stylized MKN geometric monogram */}
      <path
        d="M15 41V23L23.5 34L32 23V41"
        stroke="#FFFFFF"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M38 23V41M38 32L48 23M41.5 29L49 41"
        stroke="#D4AF37"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="32" cy="14" r="2.2" fill="#D4AF37" />
    </svg>
  );
};

interface ProductVisualProps {
  name: string;
  category: string;
  imageUrl?: string;
  sizeClass?: string;
}

export const ProductVisual: React.FC<ProductVisualProps> = ({
  name,
  category,
  imageUrl,
  sizeClass = 'w-14 h-14',
}) => {
  const [failed, setFailed] = React.useState(false);

  if (imageUrl && !failed) {
    return (
      <div className={`${sizeClass} rounded-lg overflow-hidden bg-[#EFF4EE] border border-[#E2E8E1] shrink-0`}>
        <img
          src={imageUrl}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  const cat = category.toLowerCase();
  const Icon = cat.includes('grain') || cat.includes('pulse')
    ? Wheat
    : cat.includes('oil') || cat.includes('ghee')
    ? Droplets
    : cat.includes('spice') || cat.includes('masala')
    ? Flame
    : cat.includes('tea') || cat.includes('beverage')
    ? Coffee
    : cat.includes('snack') || cat.includes('biscuit')
    ? Cookie
    : cat.includes('essential')
    ? ShoppingBasket
    : Package;

  return (
    <div
      className={`${sizeClass} rounded-lg bg-gradient-to-br from-[#EDF5F0] to-[#F7F3E6] border border-[#DCE5DC] flex flex-col items-center justify-center shrink-0 text-[#0B5D3B]`}
      aria-label={name}
    >
      <Icon className="w-5 h-5 stroke-[1.75]" />
    </div>
  );
};
