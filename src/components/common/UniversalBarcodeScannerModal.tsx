import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  X,
  Camera,
  Flashlight,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Barcode,
  Keyboard,
  Search,
  Package,
  Layers,
  ArrowRight,
  Globe,
  Loader2,
  Volume2,
  Plus,
} from 'lucide-react';
import { haptic } from '../../utils/haptic';
import { db } from '../../services/database';
import { smartScannerClientService } from '../../services/smartScannerClientService';
import { Product } from '../../types';
import { SmartProductData } from '../../server/product-scanner/types';

interface UniversalBarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScan?: (barcode: string) => void;
  onScanSuccess?: (barcode: string) => void;
  title?: string;
  subtitle?: string;
  mode?: 'inbound' | 'pos' | 'check' | 'general';
}

type ScanLookupResult =
  | {
      status: 'found_local';
      barcode: string;
      product: Product;
      variantName?: string;
    }
  | {
      status: 'searching_external';
      barcode: string;
    }
  | {
      status: 'found_external';
      barcode: string;
      externalData: SmartProductData;
    }
  | {
      status: 'not_found';
      barcode: string;
    };

function playBarcodeBeep() {
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1750, ctx.currentTime);
    gain.gain.setValueAtTime(0.18, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.12);
  } catch {
    // audio fallback
  }
}

export const UniversalBarcodeScannerModal: React.FC<UniversalBarcodeScannerModalProps> = ({
  isOpen,
  onClose,
  onScan,
  onScanSuccess,
  title = 'Shtrix-kod skaneri',
  subtitle = 'Shtrix-kodni kamera markaziga to‘g‘rilang',
  mode = 'general',
}) => {
  const [isStarting, setIsStarting] = useState(true);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [torchOn, setTorchOn] = useState(false);
  const [hasTorchCapability, setHasTorchCapability] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [scanResult, setScanResult] = useState<ScanLookupResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);

  // References to guarantee single camera stream and no duplicates
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const activeStreamRef = useRef<MediaStream | null>(null);
  const animationFrameIdRef = useRef<number | null>(null);
  const html5QrCodeRef = useRef<Html5Qrcode | null>(null);
  const isRunningRef = useRef<boolean>(false);
  const isStoppingRef = useRef<boolean>(false);
  const lastScannedTimeRef = useRef<number>(0);
  const lastScannedCodeRef = useRef<string>('');

  const viewportId = 'universal-barcode-scanner-viewport';

  /**
   * Complete, safe cleanup of all camera resources and tracks
   */
  const stopAllMediaStreams = useCallback(async () => {
    isStoppingRef.current = true;
    isRunningRef.current = false;

    // 1. Cancel BarcodeDetector animation frame loop
    if (animationFrameIdRef.current !== null) {
      cancelAnimationFrame(animationFrameIdRef.current);
      animationFrameIdRef.current = null;
    }

    // 2. Stop and clear Html5Qrcode if active
    if (html5QrCodeRef.current) {
      try {
        if (html5QrCodeRef.current.isScanning) {
          await html5QrCodeRef.current.stop();
        }
        await html5QrCodeRef.current.clear();
      } catch {
        // ignore
      }
      html5QrCodeRef.current = null;
    }

    // 3. Stop all native MediaStream tracks
    if (activeStreamRef.current) {
      try {
        activeStreamRef.current.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch {
            // ignore
          }
        });
      } catch {
        // ignore
      }
      activeStreamRef.current = null;
    }

    // 4. Detach video srcObject
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    // 5. Clean container DOM so no orphan elements remain
    const el = document.getElementById(viewportId);
    if (el) {
      el.innerHTML = '';
    }

    setTorchOn(false);
    setHasTorchCapability(false);
    isStoppingRef.current = false;
  }, []);

  /**
   * Barcode processing pipeline:
   * 1. Pauses scanning immediately
   * 2. Plays beep & haptic
   * 3. Checks SAHAR.UZ local database
   * 4. If found, displays product details
   * 5. If not found, calls external catalog lookup via smartScannerClientService
   * 6. Debounces duplicate events
   */
  const handleDetectedCode = useCallback(
    async (rawCode: string) => {
      if (!rawCode || !rawCode.trim()) return;
      const clean = rawCode.trim();

      const now = Date.now();
      // Anti-duplicate protection: 1.5s lock on same code
      if (clean === lastScannedCodeRef.current && now - lastScannedTimeRef.current < 1500) {
        return;
      }
      lastScannedTimeRef.current = now;
      lastScannedCodeRef.current = clean;

      // 1. Pause scanning
      setIsPaused(true);
      playBarcodeBeep();
      haptic.notification('success');

      // 2. Search local database first
      const localMatch = db.findProductAndVariantByBarcode(clean);
      if (localMatch && localMatch.product) {
        setScanResult({
          status: 'found_local',
          barcode: clean,
          product: localMatch.product,
          variantName: localMatch.variant?.variantName,
        });
        return;
      }

      // 3. Fallback search by barcode / SKU in products array
      const productFallback = db.getProducts().find(
        (p) =>
          !p.is_deleted &&
          ((p.barcode && p.barcode.trim() === clean) ||
            (p.sku && p.sku.trim() === clean) ||
            (p.id && p.id.trim() === clean))
      );

      if (productFallback) {
        setScanResult({
          status: 'found_local',
          barcode: clean,
          product: productFallback,
        });
        return;
      }

      // 4. Not in local database -> trigger external catalog lookup
      setScanResult({
        status: 'searching_external',
        barcode: clean,
      });

      try {
        const externalData = await smartScannerClientService.lookupBarcode(clean);
        if (externalData && externalData.name && externalData.name.value) {
          setScanResult({
            status: 'found_external',
            barcode: clean,
            externalData,
          });
        } else {
          setScanResult({
            status: 'not_found',
            barcode: clean,
          });
        }
      } catch {
        setScanResult({
          status: 'not_found',
          barcode: clean,
        });
      }
    },
    []
  );

  /**
   * Confirm the scanned barcode and trigger parent callback
   */
  const handleConfirmScan = useCallback(
    (codeToEmit?: string) => {
      const target = codeToEmit || scanResult?.barcode || lastScannedCodeRef.current;
      if (!target) return;

      stopAllMediaStreams();
      const trigger = onScan || onScanSuccess;
      if (trigger) {
        trigger(target);
      }
      onClose();
    },
    [scanResult, onScan, onScanSuccess, onClose, stopAllMediaStreams]
  );

  /**
   * Resume live scanning without closing modal
   */
  const handleResumeScanning = useCallback(() => {
    setScanResult(null);
    setIsPaused(false);
    lastScannedCodeRef.current = '';
  }, []);

  /**
   * Primary camera launcher:
   * Uses BarcodeDetector on direct video element if supported (iOS 17+, Chrome).
   * Otherwise falls back to Html5Qrcode with no shaded region duplicates.
   */
  const startCamera = useCallback(async () => {
    try {
      setCameraError(null);
      setIsStarting(true);
      setScanResult(null);
      setIsPaused(false);

      await stopAllMediaStreams();

      // Ensure modal is still open
      if (!isOpen) return;

      // Check if native BarcodeDetector is supported
      const hasNativeBarcodeDetector =
        typeof window !== 'undefined' &&
        'BarcodeDetector' in window &&
        typeof (window as any).BarcodeDetector === 'function';

      if (hasNativeBarcodeDetector) {
        // ENGINE A: Native BarcodeDetector (Zero duplicate elements, hardware accelerated)
        const constraints: MediaStreamConstraints = {
          audio: false,
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        };

        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        activeStreamRef.current = stream;

        // Check torch capability
        try {
          const track = stream.getVideoTracks()[0];
          const caps: any = track.getCapabilities?.() || {};
          if (caps.torch) {
            setHasTorchCapability(true);
          }
        } catch {
          setHasTorchCapability(false);
        }

        if (!videoRef.current) {
          setIsStarting(false);
          return;
        }

        const videoEl = videoRef.current;
        videoEl.srcObject = stream;
        videoEl.setAttribute('playsinline', 'true');
        videoEl.setAttribute('webkit-playsinline', 'true');
        videoEl.muted = true;
        videoEl.autoplay = true;

        await new Promise<void>((resolve) => {
          if (videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
            resolve();
          } else {
            videoEl.onloadedmetadata = () => resolve();
          }
        });

        await videoEl.play().catch(() => {});
        isRunningRef.current = true;
        setIsStarting(false);

        // Initialize BarcodeDetector with SAHAR.UZ supported formats
        const detector = new (window as any).BarcodeDetector({
          formats: [
            'ean_13',
            'ean_8',
            'upc_a',
            'upc_e',
            'code_128',
            'qr_code',
            'code_39',
            'code_93',
            'itf',
            'data_matrix',
          ],
        });

        let lastDetectTimestamp = 0;

        const scanFrame = async (timestamp: number) => {
          if (!isRunningRef.current || isStoppingRef.current) return;

          // Throttle detection to ~20 fps (every 50ms) to save CPU/battery
          if (timestamp - lastDetectTimestamp >= 50 && !isPaused) {
            lastDetectTimestamp = timestamp;

            if (videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
              try {
                const barcodes = await detector.detect(videoEl);
                if (barcodes && barcodes.length > 0) {
                  const raw = barcodes[0].rawValue;
                  if (raw) {
                    handleDetectedCode(raw);
                  }
                }
              } catch {
                // per-frame detection failure ignored
              }
            }
          }

          if (isRunningRef.current) {
            animationFrameIdRef.current = requestAnimationFrame(scanFrame);
          }
        };

        animationFrameIdRef.current = requestAnimationFrame(scanFrame);
      } else {
        // ENGINE B: Html5Qrcode fallback (cleanly mounted with NO shaded region)
        await new Promise((r) => setTimeout(r, 60));
        const el = document.getElementById(viewportId);
        if (!el) {
          setIsStarting(false);
          return;
        }
        el.innerHTML = '';

        const supportedFormats = [
          Html5QrcodeSupportedFormats.EAN_13,
          Html5QrcodeSupportedFormats.EAN_8,
          Html5QrcodeSupportedFormats.UPC_A,
          Html5QrcodeSupportedFormats.UPC_E,
          Html5QrcodeSupportedFormats.CODE_128,
          Html5QrcodeSupportedFormats.CODE_39,
          Html5QrcodeSupportedFormats.CODE_93,
          Html5QrcodeSupportedFormats.ITF,
          Html5QrcodeSupportedFormats.CODABAR,
          Html5QrcodeSupportedFormats.QR_CODE,
          Html5QrcodeSupportedFormats.DATA_MATRIX,
        ];

        const html5QrCode = new Html5Qrcode(viewportId, {
          formatsToSupport: supportedFormats,
          verbose: false,
        });
        html5QrCodeRef.current = html5QrCode;

        // Note: We do NOT provide qrbox to avoid html5-qrcode creating duplicate #qr-shaded-region divs!
        const config = {
          fps: 20,
          aspectRatio: undefined,
          experimentalFeatures: {
            useBarCodeDetectorIfSupported: true,
          },
        };

        await html5QrCode.start(
          { facingMode },
          config,
          (decodedText: string) => {
            if (!isPaused) {
              handleDetectedCode(decodedText);
            }
          },
          () => {
            // per frame silent error
          }
        );

        isRunningRef.current = true;
        setIsStarting(false);

        // Check torch
        try {
          const capabilities: any = html5QrCode.getRunningTrackCameraCapabilities();
          if (capabilities && capabilities.torch) {
            setHasTorchCapability(true);
          }
        } catch {
          setHasTorchCapability(false);
        }
      }
    } catch (err: any) {
      console.warn('[SAHAR Barcode Scanner Error]', err);
      setIsStarting(false);
      isRunningRef.current = false;
      setCameraError(
        'Kamera ochilmadi yoki ruxsat berilmadi. iPhone Sozlamalari (Settings) > Safari > Camera bo‘limidan ruxsatni tekshiring yoki shtrix-kodni qo‘lda kiriting.'
      );
    }
  }, [facingMode, isOpen, isPaused, stopAllMediaStreams, handleDetectedCode]);

  // Lifecycle
  useEffect(() => {
    if (!isOpen) {
      stopAllMediaStreams();
      setCameraError(null);
      setScanResult(null);
      setIsStarting(true);
      return;
    }

    startCamera();

    return () => {
      stopAllMediaStreams();
    };
  }, [isOpen, facingMode, stopAllMediaStreams, startCamera]);

  const handleToggleTorch = async () => {
    try {
      const nextTorch = !torchOn;
      if (activeStreamRef.current) {
        const track = activeStreamRef.current.getVideoTracks()[0];
        if (track) {
          await track.applyConstraints({
            advanced: [{ torch: nextTorch } as any],
          });
          setTorchOn(nextTorch);
          return;
        }
      }

      if (html5QrCodeRef.current && isRunningRef.current) {
        await html5QrCodeRef.current.applyVideoConstraints({
          advanced: [{ torch: nextTorch } as any],
        });
        setTorchOn(nextTorch);
      }
    } catch {
      // torch not supported on hardware
    }
  };

  const handleSwitchCamera = () => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    handleDetectedCode(manualCode.trim());
  };

  const handleTelegramScan = () => {
    if (typeof window !== 'undefined' && (window as any).Telegram?.WebApp?.showScanQrPopup) {
      (window as any).Telegram.WebApp.showScanQrPopup(
        { text: 'SAHAR.UZ • Shtrix-kod yoki QR kodni skanerlang' },
        (text: string) => {
          if (text) {
            handleDetectedCode(text);
            (window as any).Telegram.WebApp.closeScanQrPopup();
            return true;
          }
          return false;
        }
      );
    }
  };

  if (!isOpen) return null;

  return (
    <div
      id="universal-barcode-scanner-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/85 backdrop-blur-md animate-fade-in"
      style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
    >
      <div className="relative w-full max-w-lg bg-stone-950 text-white rounded-3xl overflow-hidden shadow-2xl border border-stone-800 flex flex-col max-h-[94vh]">
        {/* ============================================================== */}
        {/* 1. QIZIL YUQORI NAVIGATSIYA PANEL (RED SAHAR BRAND HEADER)    */}
        {/* ============================================================== */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-stone-800 bg-linear-to-r from-red-600 via-rose-600 to-red-700 text-white shadow-md">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-white/20 backdrop-blur-xs flex items-center justify-center text-white shadow-inner">
              <Barcode className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] uppercase font-black tracking-wider px-1.5 py-0.5 rounded-sm bg-black/25 text-white/90">
                  SAHAR.UZ
                </span>
                <h3 className="text-sm font-black text-white leading-tight">{title}</h3>
              </div>
              <p className="text-[11px] text-red-100 font-medium leading-tight">{subtitle}</p>
            </div>
          </div>

          <button
            type="button"
            id="close-barcode-scanner-btn"
            onClick={() => {
              stopAllMediaStreams();
              onClose();
            }}
            className="w-8 h-8 rounded-full bg-black/25 hover:bg-black/40 text-white flex items-center justify-center transition-colors cursor-pointer"
            title="Yopish"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* ============================================================== */}
        {/* 2. CAMERA VIEWPORT CONTAINER (SINGLE ACTIVE VIDEO ELEMENT)     */}
        {/* ============================================================== */}
        <div
          ref={containerRef}
          className="relative w-full bg-black min-h-[290px] h-[310px] sm:h-[350px] flex items-center justify-center overflow-hidden"
        >
          {/* A. Native video element (Primary engine for iOS 17+ and Chrome) */}
          <video
            ref={videoRef}
            playsInline
            webkit-playsinline="true"
            autoPlay
            muted
            className="absolute inset-0 w-full h-full object-cover z-0"
          />

          {/* B. Html5Qrcode fallback container (Secondary engine) */}
          <div
            id={viewportId}
            className="absolute inset-0 w-full h-full [&_video]:w-full! [&_video]:h-full! [&_video]:object-cover! [&_video]:block! [&_#qr-shaded-region]:hidden! z-0"
          />

          {/* ============================================================== */}
          {/* 3. SKANERLASH RAMKASI (CENTERED GREEN HUD RETICLE)             */}
          {/* ============================================================== */}
          <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center p-4 z-10">
            {/* Viewfinder Target Reticle */}
            <div className="relative w-[270px] sm:w-[320px] h-[160px] sm:h-[180px] border-2 border-dashed border-emerald-500/80 rounded-2xl flex items-center justify-center overflow-hidden shadow-[0_0_30px_rgba(16,185,129,0.35)] backdrop-contrast-105">
              {/* Glowing Corner Brackets */}
              <div className="absolute top-1 left-1 w-5 h-5 border-t-3 border-l-3 border-emerald-400 rounded-tl-lg" />
              <div className="absolute top-1 right-1 w-5 h-5 border-t-3 border-r-3 border-emerald-400 rounded-tr-lg" />
              <div className="absolute bottom-1 left-1 w-5 h-5 border-b-3 border-l-3 border-emerald-400 rounded-bl-lg" />
              <div className="absolute bottom-1 right-1 w-5 h-5 border-b-3 border-r-3 border-emerald-400 rounded-br-lg" />

              {/* Animated Red Laser Scan Line */}
              <div className="absolute left-2 right-2 h-0.5 bg-linear-to-r from-transparent via-red-500 to-transparent shadow-[0_0_10px_#ef4444] animate-[bounce_2s_infinite]" />

              {/* Status Indicator */}
              <div className="text-[10px] uppercase font-mono font-bold tracking-widest text-emerald-300 bg-black/60 px-2.5 py-1 rounded-md backdrop-blur-xs border border-emerald-500/30">
                {isPaused ? 'SHTRIX-KOD ANIQLANDI' : 'SHTRIX-KOD QIDIRILMOQDA...'}
              </div>
            </div>

            {/* Instruction Badge */}
            <p className="mt-3 text-[11px] font-semibold text-stone-200 bg-stone-950/80 px-3.5 py-1 rounded-full border border-stone-800 backdrop-blur-xs text-center shadow-md">
              Shtrix-kodni yashil ramka ichiga to‘g‘rilang
            </p>
          </div>

          {/* Camera Starting Spinner */}
          {isStarting && (
            <div className="absolute inset-0 bg-stone-950 flex flex-col items-center justify-center gap-2.5 text-stone-300 z-20">
              <div className="w-8 h-8 border-3 border-red-500 border-t-transparent rounded-full animate-spin" />
              <p className="text-xs font-bold">Kamera ishga tushirilmoqda...</p>
            </div>
          )}

          {/* Camera Permission / Device Error Banner */}
          {cameraError && (
            <div className="absolute inset-0 bg-stone-950 p-6 flex flex-col items-center justify-center text-center gap-3 z-20">
              <AlertCircle className="w-10 h-10 text-amber-500 animate-pulse" />
              <p className="text-xs text-stone-300 max-w-sm leading-relaxed">{cameraError}</p>
              <div className="flex gap-2 mt-1">
                <button
                  type="button"
                  onClick={startCamera}
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-md shadow-red-600/30 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Qayta urinish</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* ============================================================== */}
        {/* 4. SCANNED PRODUCT PREVIEW & LOOKUP CARD (OVERLAY / BANNER)    */}
        {/* ============================================================== */}
        {scanResult && (
          <div className="p-3.5 bg-stone-900 border-t border-stone-800 animate-slide-up space-y-3">
            {scanResult.status === 'searching_external' && (
              <div className="flex items-center gap-3 p-3 bg-stone-950 rounded-2xl border border-stone-800">
                <Loader2 className="w-5 h-5 text-red-500 animate-spin" />
                <div className="flex-1">
                  <p className="text-xs font-bold text-white">Ombordan va kataloglardan qidirilmoqda...</p>
                  <p className="text-[11px] font-mono text-stone-400">{scanResult.barcode}</p>
                </div>
              </div>
            )}

            {scanResult.status === 'found_local' && (
              <div className="p-3 bg-stone-950 rounded-2xl border border-emerald-500/40 space-y-2.5 shadow-lg">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    {scanResult.product.image ? (
                      <img
                        src={scanResult.product.image}
                        alt={scanResult.product.name_uz || scanResult.product.nameUz}
                        className="w-12 h-12 rounded-xl object-cover border border-stone-800 shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-stone-800 flex items-center justify-center text-stone-500 shrink-0">
                        <Package className="w-6 h-6" />
                      </div>
                    )}
                    <div>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                        <CheckCircle2 className="w-3 h-3" />
                        Omborda mavjud
                      </span>
                      <h4 className="text-xs sm:text-sm font-black text-white line-clamp-1 mt-0.5">
                        {scanResult.product.name_uz || scanResult.product.nameUz}
                      </h4>
                      <p className="text-[11px] font-mono text-stone-400">
                        Kod: {scanResult.barcode} {scanResult.variantName ? `• ${scanResult.variantName}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="text-xs sm:text-sm font-black text-emerald-400 font-mono">
                      {(scanResult.product.price || 0).toLocaleString()} so‘m
                    </div>
                    <div className="text-[10px] text-stone-400 font-medium">
                      Qoldiq: {scanResult.product.stock_quantity ?? (scanResult.product as any).stockQuantity ?? 0}{' '}
                      {scanResult.product.unit || 'dona'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1 border-t border-stone-800">
                  <button
                    type="button"
                    onClick={() => handleConfirmScan()}
                    className="flex-1 py-2 px-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-md shadow-emerald-600/30"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Tanlash va qabul qilish</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleResumeScanning}
                    className="py-2 px-3 bg-stone-800 hover:bg-stone-700 text-stone-300 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                  >
                    Qayta skanerlash
                  </button>
                </div>
              </div>
            )}

            {scanResult.status === 'found_external' && (
              <div className="p-3 bg-stone-950 rounded-2xl border border-blue-500/40 space-y-2.5 shadow-lg">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    {scanResult.externalData.images?.[0]?.thumbUrl ? (
                      <img
                        src={scanResult.externalData.images[0].thumbUrl}
                        alt={scanResult.externalData.name?.value || ''}
                        className="w-12 h-12 rounded-xl object-cover border border-stone-800 shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-stone-800 flex items-center justify-center text-stone-500 shrink-0">
                        <Globe className="w-6 h-6 text-blue-400" />
                      </div>
                    )}
                    <div>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/20 text-blue-400 border border-blue-500/30">
                        <Globe className="w-3 h-3" />
                        Tashqi katalogdan topildi
                      </span>
                      <h4 className="text-xs sm:text-sm font-black text-white line-clamp-1 mt-0.5">
                        {scanResult.externalData.name?.value || 'Nomsiz mahsulot'}
                      </h4>
                      <p className="text-[11px] text-stone-400">
                        {scanResult.externalData.brand?.value || 'Brendsiz'} • {scanResult.externalData.category?.value || 'Kategoriya'}
                      </p>
                    </div>
                  </div>

                  <div className="text-right">
                    <span className="text-[10px] font-mono text-stone-400 block">{scanResult.barcode}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1 border-t border-stone-800">
                  <button
                    type="button"
                    onClick={() => handleConfirmScan()}
                    className="flex-1 py-2 px-3 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-md shadow-blue-600/30"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Omborga kiritish</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleResumeScanning}
                    className="py-2 px-3 bg-stone-800 hover:bg-stone-700 text-stone-300 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                  >
                    Qayta skanerlash
                  </button>
                </div>
              </div>
            )}

            {scanResult.status === 'not_found' && (
              <div className="p-3 bg-stone-950 rounded-2xl border border-amber-500/40 space-y-2.5 shadow-lg">
                <div className="flex items-start gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
                    <AlertCircle className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-xs font-black text-white">Mahsulot topilmadi</h4>
                    <p className="text-[11px] text-stone-400">
                      Shtrix-kod: <span className="font-mono text-amber-300 font-bold">{scanResult.barcode}</span> ombor
                      bazasida va kataloglarda mavjud emas.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1 border-t border-stone-800">
                  <button
                    type="button"
                    onClick={() => handleConfirmScan()}
                    className="flex-1 py-2 px-3 bg-stone-800 hover:bg-stone-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer border border-stone-700"
                  >
                    <span>Shu kodni tanlash</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleResumeScanning}
                    className="py-2 px-3 bg-red-600 hover:bg-red-500 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-md shadow-red-600/30"
                  >
                    Qayta skanerlash
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ============================================================== */}
        {/* 5. BOTTOM CONTROLS & MANUAL ENTRY (DARK THEME PRESERVED)      */}
        {/* ============================================================== */}
        <div className="p-3.5 bg-stone-950 border-t border-stone-800 space-y-3">
          {/* Hardware & Telegram Actions Bar */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                id="switch-camera-btn"
                onClick={handleSwitchCamera}
                className="px-3 py-1.5 bg-stone-800 hover:bg-stone-700 text-stone-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer border border-stone-700"
                title="Kamerani almashtirish (Oldi/Orqa)"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Kamera almashtirish</span>
              </button>

              {hasTorchCapability && (
                <button
                  type="button"
                  id="toggle-torch-btn"
                  onClick={handleToggleTorch}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer border ${
                    torchOn
                      ? 'bg-amber-500 text-stone-950 font-black border-amber-400'
                      : 'bg-stone-800 hover:bg-stone-700 text-stone-200 border-stone-700'
                  }`}
                >
                  <Flashlight className="w-3.5 h-3.5" />
                  <span>{torchOn ? 'Chiroq o‘chirish' : 'Chiroq yoqish'}</span>
                </button>
              )}
            </div>

            {/* Telegram Mini App Native QR/Barcode Scanner Option */}
            {typeof window !== 'undefined' && (window as any).Telegram?.WebApp?.showScanQrPopup && (
              <button
                type="button"
                onClick={handleTelegramScan}
                className="px-2.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-md shadow-blue-600/30"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Telegram skaner</span>
              </button>
            )}
          </div>

          {/* Manual Barcode Input Form */}
          <form onSubmit={handleManualSubmit} className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-stone-400">
              <Keyboard className="w-3.5 h-3.5" />
              <span>Yoki shtrix-kodni qo‘lda kiriting:</span>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  id="manual-barcode-input"
                  placeholder="Masalan: 4786490485775"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-stone-900 border border-stone-700 rounded-xl text-xs font-mono font-bold text-white placeholder-stone-500 focus:outline-hidden focus:border-red-500 focus:ring-1 focus:ring-red-500 transition-colors"
                />
                <Barcode className="w-4 h-4 text-stone-500 absolute left-3 top-2.5" />
              </div>

              <button
                type="submit"
                id="submit-manual-barcode-btn"
                disabled={!manualCode.trim()}
                className="px-4 py-2 bg-red-600 hover:bg-red-500 disabled:opacity-40 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-md shadow-red-600/30"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Qidirish</span>
              </button>
            </div>

            {/* Sample Quick Barcode test buttons */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[10px] text-stone-500">Test namunalari:</span>
              <button
                type="button"
                onClick={() => {
                  setManualCode('4786490485775');
                  handleDetectedCode('4786490485775');
                }}
                className="px-2 py-0.5 bg-stone-800 hover:bg-stone-700 rounded-lg text-[10px] font-mono text-emerald-300 border border-stone-700 cursor-pointer transition-colors"
              >
                🧻 Salfetka 20d (4786490485775)
              </button>
              <button
                type="button"
                onClick={() => {
                  setManualCode('4786490485771');
                  handleDetectedCode('4786490485771');
                }}
                className="px-2 py-0.5 bg-stone-800 hover:bg-stone-700 rounded-lg text-[10px] font-mono text-stone-300 border border-stone-700 cursor-pointer transition-colors"
              >
                Salfetka 10d (4786490485771)
              </button>
              <button
                type="button"
                onClick={() => {
                  setManualCode('4780012345678');
                  handleDetectedCode('4780012345678');
                }}
                className="px-2 py-0.5 bg-stone-800 hover:bg-stone-700 rounded-lg text-[10px] font-mono text-amber-300 border border-stone-700 cursor-pointer transition-colors"
              >
                Ramen (4780012345678)
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
