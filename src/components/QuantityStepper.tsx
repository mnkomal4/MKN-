import React, { useEffect, useState } from 'react';
import { AlertTriangle, Minus, Plus, Trash2, Check, X } from 'lucide-react';
import type { CartItem } from '../types/store';
import { formatCurrency } from '../lib/firebase';

interface QuantityStepperProps {
  item: CartItem;
  onUpdateQuantity: (productId: string, nextQty: number) => void;
  onRemoveItem: (productId: string) => void;
}

export const QuantityStepper: React.FC<QuantityStepperProps> = ({
  item,
  onUpdateQuantity,
  onRemoveItem,
}) => {
  const [editing, setEditing] = useState(false);
  const [draftQty, setDraftQty] = useState(String(item.quantity));
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [stockWarning, setStockWarning] = useState<string | null>(null);

  useEffect(() => {
    if (!editing) {
      setDraftQty(String(item.quantity));
    }
  }, [item.quantity, editing]);

  const stepSize = item.allowDecimalQty ? (item.quantity < 1 ? 0.25 : 0.5) : 1;
  const minThreshold = item.allowDecimalQty ? 0.25 : 1;

  const trySetQty = (rawNext: number) => {
    setConfirmRemove(false);
    const rounded = item.allowDecimalQty
      ? Math.round(rawNext * 1000) / 1000
      : Math.round(rawNext);

    if (rounded <= 0) {
      setConfirmRemove(true);
      return;
    }

    if (rounded > item.availableStock) {
      setStockWarning(`Only ${item.availableStock} ${item.unit} available in stock`);
      onUpdateQuantity(item.productId, item.availableStock);
      return;
    }

    setStockWarning(null);
    onUpdateQuantity(item.productId, rounded);
  };

  const handleDecrease = () => {
    if (item.quantity <= minThreshold) {
      setConfirmRemove(true);
      return;
    }
    const next = item.allowDecimalQty
      ? Math.max(0.25, item.quantity - stepSize)
      : item.quantity - 1;
    trySetQty(next);
  };

  const handleIncrease = () => {
    setConfirmRemove(false);
    const next = item.allowDecimalQty ? item.quantity + stepSize : item.quantity + 1;
    if (item.availableStock <= 0) {
      setStockWarning('Out of stock');
      return;
    }
    if (next > item.availableStock) {
      setStockWarning(`Max available stock: ${item.availableStock} ${item.unit}`);
      return;
    }
    setStockWarning(null);
    onUpdateQuantity(item.productId, Math.round(next * 1000) / 1000);
  };

  const commitDraftQty = () => {
    const parsed = Number(draftQty);
    setEditing(false);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setConfirmRemove(true);
      setDraftQty(String(item.quantity));
      return;
    }
    trySetQty(parsed);
  };

  return (
    <div className="p-3 rounded-lg bg-[#F8FAF7] border border-[#E2E8E1] space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-[#112218] truncate">{item.name}</div>
          <div className="text-xs text-[#4A5D50] tabular-nums">
            {formatCurrency(item.unitPrice)} / {item.unit}
            <span className="mx-1.5" aria-hidden="true">·</span>
            Stock: {item.availableStock} {item.unit}
          </div>
        </div>
        <button
          type="button"
          onClick={() => onRemoveItem(item.productId)}
          aria-label={`Remove ${item.name}`}
          title="Remove product"
          className="p-1.5 rounded-md text-[#64748B] hover:text-[#B91C1C] hover:bg-[#FEF2F2] transition-colors cursor-pointer shrink-0"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {/* Mandatory [ - ] qty [ + ] Control + Total */}
      <div className="flex items-center justify-between gap-3">
        <div className="inline-flex items-center rounded-lg border border-[#CBD5CB] bg-white overflow-hidden">
          <button
            type="button"
            onClick={handleDecrease}
            aria-label={`Decrease quantity of ${item.name}`}
            className="w-11 h-10 flex items-center justify-center text-[#112218] hover:bg-[#EFF4EE] active:bg-[#DCE7DC] transition-colors cursor-pointer"
          >
            <Minus className="w-4 h-4" />
          </button>

          {editing ? (
            <input
              type="number"
              step={item.allowDecimalQty ? '0.05' : '1'}
              min={item.allowDecimalQty ? '0.05' : '1'}
              max={item.availableStock}
              value={draftQty}
              autoFocus
              onChange={(e) => setDraftQty(e.target.value)}
              onBlur={commitDraftQty}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitDraftQty();
                if (e.key === 'Escape') {
                  setEditing(false);
                  setDraftQty(String(item.quantity));
                }
              }}
              className="w-16 h-10 text-center text-sm font-mono font-semibold text-[#0B5D3B] bg-[#F8FAF7] border-x border-[#CBD5CB] focus:outline-none tabular-nums"
            />
          ) : (
            <button
              type="button"
              onClick={() => {
                setDraftQty(String(item.quantity));
                setEditing(true);
              }}
              title="Tap to enter exact quantity"
              className="min-w-[3.75rem] h-10 px-2 text-center text-sm font-mono font-semibold text-[#112218] hover:bg-[#F8FAF7] border-x border-[#CBD5CB] cursor-pointer tabular-nums"
            >
              {item.quantity} {item.allowDecimalQty ? item.unit : ''}
            </button>
          )}

          <button
            type="button"
            onClick={handleIncrease}
            disabled={item.quantity >= item.availableStock}
            aria-label={`Increase quantity of ${item.name}`}
            className="w-11 h-10 flex items-center justify-center text-[#0B5D3B] hover:bg-[#EFF4EE] active:bg-[#DCE7DC] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        <div className="text-right">
          <div className="text-[11px] text-[#4A5D50]">Total</div>
          <div className="text-base font-mono font-bold text-[#0B5D3B] tabular-nums">
            {formatCurrency(item.lineTotal)}
          </div>
        </div>
      </div>

      {/* Quick weight presets for decimal items */}
      {item.allowDecimalQty && (
        <div className="flex items-center gap-1.5 flex-wrap">
          {[0.25, 0.5, 1, 1.5, 2].map((preset) => (
            <button
              key={preset}
              type="button"
              disabled={preset > item.availableStock}
              onClick={() => trySetQty(preset)}
              className={`px-2 py-1 text-[11px] font-mono rounded border transition-colors cursor-pointer disabled:opacity-35 ${
                item.quantity === preset
                  ? 'bg-[#0B5D3B] text-white border-[#0B5D3B]'
                  : 'bg-white text-[#4A5D50] border-[#DCE5DC] hover:border-[#0B5D3B]'
              }`}
            >
              {preset} {item.unit}
            </button>
          ))}
        </div>
      )}

      {/* Confirm Removal at min quantity */}
      {confirmRemove && (
        <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
          <span>Remove {item.name} from bill?</span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onRemoveItem(item.productId)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#B91C1C] text-white font-medium cursor-pointer"
            >
              <Check className="w-3 h-3" />
              Remove
            </button>
            <button
              type="button"
              onClick={() => setConfirmRemove(false)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white border border-[#E5E7EB] text-[#374151] cursor-pointer"
            >
              <X className="w-3 h-3" />
              Keep
            </button>
          </div>
        </div>
      )}

      {/* Insufficient Stock Warning */}
      {(stockWarning || item.quantity >= item.availableStock) && (
        <div className="flex items-center gap-1.5 text-xs text-[#B45309] bg-[#FFFBEB] border border-[#FDE68A] px-2.5 py-1.5 rounded-md">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>
            {stockWarning || `Stock limit reached (${item.availableStock} ${item.unit} available)`}
          </span>
        </div>
      )}
    </div>
  );
};
