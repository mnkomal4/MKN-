import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { Camera, X, CheckCircle2, AlertCircle, Keyboard, Repeat, Volume2 } from 'lucide-react';
import type { Product } from '../types/store';
import { formatCurrency } from '../lib/firebase';

interface BarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScanCode: (code: string) => { found: boolean; product?: Product; message: string };
  canRegisterProduct: boolean;
  onRequestRegisterBarcode?: (barcode: string) => void;
}

function playBeep(success: boolean) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = success ? 'sine' : 'sawtooth';
    osc.frequency.setValueAtTime(success ? 1180 : 280, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.14);
  } catch {
    // Ignore audio context block
  }
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  isOpen,
  onClose,
  onScanCode,
  canRegisterProduct,
  onRequestRegisterBarcode,
}) => {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScannedRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const [continuous, setContinuous] = useState(true);
  const [cameraStatus, setCameraStatus] = useState<'starting' | 'active' | 'error'>('starting');
  const [cameraError, setCameraError] = useState<string>('');
  const [manualCode, setManualCode] = useState('');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [feedback, setFeedback] = useState<{
    found: boolean;
    code: string;
    message: string;
    product?: Product;
  } | null>(null);

  const handleDecoded = (decodedText: string) => {
    const clean = decodedText.trim();
    if (!clean) return;
    const now = Date.now();
    // Duplicate-scan cooldown guard (1.8s for same barcode)
    if (lastScannedRef.current.code === clean && now - lastScannedRef.current.at < 1800) {
      return;
    }
    lastScannedRef.current = { code: clean, at: now };

    const result = onScanCode(clean);
    if (soundEnabled) playBeep(result.found);
    setFeedback({
      found: result.found,
      code: clean,
      message: result.message,
      product: result.product,
    });

    if (!continuous && result.found) {
      onClose();
    }
  };

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    const elementId = 'mkn-barcode-reader';

    const startScanner = async () => {
      setCameraStatus('starting');
      setCameraError('');
      try {
        const html5QrCode = new Html5Qrcode(elementId, {
          formatsToSupport: [
            Html5QrcodeSupportedFormats.QR_CODE,
            Html5QrcodeSupportedFormats.EAN_13,
            Html5QrcodeSupportedFormats.EAN_8,
            Html5QrcodeSupportedFormats.UPC_A,
            Html5QrcodeSupportedFormats.UPC_E,
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.CODE_39,
            Html5QrcodeSupportedFormats.ITF,
          ],
          verbose: false,
        });
        scannerRef.current = html5QrCode;

        await html5QrCode.start(
          { facingMode: 'environment' },
          { fps: 12, qrbox: { width: 250, height: 150 } },
          (decodedText) => {
            if (!cancelled) {
              handleDecoded(decodedText);
            }
          },
          () => {
            // Frame without barcode
          }
        );

        if (!cancelled) {
          setCameraStatus('active');
        }
      } catch (err) {
        if (!cancelled) {
          setCameraStatus('error');
          setCameraError(
            err instanceof Error
              ? err.message
              : 'Camera permission denied or no camera detected. Use manual barcode entry below.'
          );
        }
      }
    };

    const timer = setTimeout(startScanner, 120);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      const instance = scannerRef.current;
      scannerRef.current = null;
      if (instance) {
        instance
          .stop()
          .then(() => instance.clear())
          .catch(() => {
            // Ignore cleanup errors
          });
      }
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const submitManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    const result = onScanCode(manualCode.trim());
    if (soundEnabled) playBeep(result.found);
    setFeedback({
      found: result.found,
      code: manualCode.trim(),
      message: result.message,
      product: result.product,
    });
    setManualCode('');
    if (!continuous && result.found) {
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-[#E2E8E1] rounded-xl max-w-xl w-full overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E2E8E1]">
          <div className="flex items-center gap-2.5">
            <Camera className="w-5 h-5 text-[#0B5D3B]" />
            <div>
              <h2 className="text-base font-display font-bold text-[#112218]">
                Smart Barcode & QR Scanner
              </h2>
              <p className="text-xs text-[#4A5D50]">
                Supports EAN-13, UPC, Code-128 & QR product codes
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scanner"
            className="p-2 rounded-lg text-[#4A5D50] hover:bg-[#EFF4EE] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Controls bar */}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <button
              type="button"
              onClick={() => setContinuous((prev) => !prev)}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                continuous
                  ? 'bg-[#0B5D3B] text-white border-[#0B5D3B]'
                  : 'bg-[#F8FAF7] text-[#4A5D50] border-[#DCE5DC]'
              }`}
            >
              <Repeat className="w-3.5 h-3.5" />
              Continuous Scan: {continuous ? 'On' : 'Off'}
            </button>

            <button
              type="button"
              onClick={() => setSoundEnabled((s) => !s)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#F8FAF7] text-[#4A5D50] border border-[#DCE5DC] cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5" />
              Beep: {soundEnabled ? 'On' : 'Muted'}
            </button>
          </div>

          {/* Camera Viewport */}
          <div className="relative rounded-xl overflow-hidden bg-[#112218] min-h-[240px] flex items-center justify-center">
            <div id="mkn-barcode-reader" className="w-full" />
            {cameraStatus === 'starting' && (
              <div className="absolute inset-0 flex items-center justify-center text-xs text-white/80">
                Initializing device camera...
              </div>
            )}
            {cameraStatus === 'error' && (
              <div className="p-6 text-center space-y-2 text-white">
                <AlertCircle className="w-8 h-8 text-[#D4AF37] mx-auto" />
                <p className="text-sm font-semibold">Camera Unavailable</p>
                <p className="text-xs text-white/75 max-w-sm mx-auto">{cameraError}</p>
              </div>
            )}
          </div>

          {/* Live Scan Feedback */}
          {feedback && (
            <div
              className={`flex items-center justify-between gap-3 p-3.5 rounded-lg border text-xs ${
                feedback.found
                  ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                  : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {feedback.found ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="font-semibold truncate">{feedback.message}</div>
                  {feedback.product && (
                    <div className="font-mono text-[11px] opacity-85 tabular-nums">
                      Barcode {feedback.code} · {formatCurrency(feedback.product.sellingPrice)} /{' '}
                      {feedback.product.unit}
                    </div>
                  )}
                </div>
              </div>
              {!feedback.found && canRegisterProduct && onRequestRegisterBarcode && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onRequestRegisterBarcode(feedback.code);
                  }}
                  className="px-3 py-1.5 rounded-md bg-[#0B5D3B] text-white font-semibold shrink-0 cursor-pointer"
                >
                  Register Barcode
                </button>
              )}
            </div>
          )}

          {/* Manual Barcode Entry Fallback */}
          <form onSubmit={submitManual} className="flex items-center gap-2">
            <div className="relative flex-1">
              <Keyboard className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Type or USB-scan barcode (e.g. 8901058000101)"
                className="w-full pl-9 pr-3 py-2.5 text-sm font-mono bg-[#F8FAF7] border border-[#CBD5CB] rounded-lg focus:outline-none focus:border-[#0B5D3B]"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2.5 rounded-lg bg-[#0B5D3B] hover:bg-[#08472D] text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
            >
              Lookup
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
