import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Archive, Loader2, RotateCcw, Trash2, AlertTriangle, X } from 'lucide-react';
import { telegramService } from '../../services/telegramService';

// ============================================================================
// Global Single-Open-Item Coordinator & Duplicate-Delete Lock Registry
// Guarantees:
// 1. Only ONE swiped item can be open across the entire viewport at a time.
// 2. Parallel / duplicate delete requests for the same itemId are blocked.
// ============================================================================
type CloseListener = (activeId: string | null) => void;

let globalActiveSwipeId: string | null = null;
const swipeListeners = new Set<CloseListener>();
const globalInFlightDeleteIds = new Set<string>();

export const swipeCoordinator = {
  setActive(id: string | null) {
    if (globalActiveSwipeId === id) return;
    globalActiveSwipeId = id;
    swipeListeners.forEach((fn) => fn(id));
  },
  getActive(): string | null {
    return globalActiveSwipeId;
  },
  subscribe(fn: CloseListener): () => void {
    swipeListeners.add(fn);
    return () => {
      swipeListeners.delete(fn);
    };
  },
  closeAll() {
    this.setActive(null);
  },
};

// Close any open swipe when Escape is pressed or user scrolls page vertically
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && globalActiveSwipeId !== null) {
      swipeCoordinator.closeAll();
    }
  });
}

// ============================================================================
// Global Undo Toast Snackbar Registry (works in both Customer & Admin screens)
// ============================================================================
export interface UndoToastPayload {
  id: string;
  message: string;
  type: 'success' | 'error' | 'info';
  undoLabel?: string;
  onUndo?: () => void | Promise<void>;
}

type UndoToastListener = (payload: UndoToastPayload | null) => void;
let currentUndoToast: UndoToastPayload | null = null;
let undoToastTimer: ReturnType<typeof setTimeout> | null = null;
const undoToastListeners = new Set<UndoToastListener>();

export function showSwipeFeedbackToast(payload: Omit<UndoToastPayload, 'id'>, durationMs?: number) {
  const id = `swipe-toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  currentUndoToast = { ...payload, id };
  undoToastListeners.forEach((fn) => fn(currentUndoToast));

  if (undoToastTimer) clearTimeout(undoToastTimer);
  const timeout = durationMs ?? (payload.onUndo ? 5500 : 3000);
  undoToastTimer = setTimeout(() => {
    if (currentUndoToast?.id === id) {
      currentUndoToast = null;
      undoToastListeners.forEach((fn) => fn(null));
    }
  }, timeout);
}

export function dismissSwipeFeedbackToast() {
  if (undoToastTimer) clearTimeout(undoToastTimer);
  currentUndoToast = null;
  undoToastListeners.forEach((fn) => fn(null));
}

export const GlobalSwipeUndoToast: React.FC = () => {
  const [toast, setToast] = useState<UndoToastPayload | null>(currentUndoToast);
  const [isUndoing, setIsUndoing] = useState(false);

  useEffect(() => {
    const handler: UndoToastListener = (next) => {
      setToast(next);
      setIsUndoing(false);
    };
    undoToastListeners.add(handler);
    return () => {
      undoToastListeners.delete(handler);
    };
  }, []);

  if (!toast || typeof document === 'undefined') return null;

  const handleUndoClick = async () => {
    if (!toast.onUndo || isUndoing) return;
    setIsUndoing(true);
    try {
      await toast.onUndo();
      telegramService.haptic('light');
      dismissSwipeFeedbackToast();
    } catch {
      setIsUndoing(false);
    }
  };

  return createPortal(
    <div
      className="fixed bottom-20 left-0 right-0 z-[120] px-4 pointer-events-none flex justify-center animate-in fade-in slide-in-from-bottom-4 duration-200"
      role="status"
      aria-live="polite"
    >
      <div
        className={`pointer-events-auto max-w-md w-full sm:w-auto px-4 py-2.5 rounded-2xl shadow-2xl border backdrop-blur-md flex items-center justify-between gap-3 text-xs font-semibold ${
          toast.type === 'error'
            ? 'bg-red-950/95 text-red-50 border-red-800'
            : 'bg-stone-900/95 text-white border-stone-700/80'
        }`}
      >
        <span className="leading-snug">{toast.message}</span>
        <div className="flex items-center gap-1.5 shrink-0">
          {toast.onUndo && (
            <button
              type="button"
              disabled={isUndoing}
              onClick={handleUndoClick}
              className="px-2.5 py-1 rounded-xl bg-amber-400 hover:bg-amber-300 active:scale-95 text-stone-950 font-extrabold text-[11px] inline-flex items-center gap-1 transition-all cursor-pointer disabled:opacity-60"
            >
              {isUndoing ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <RotateCcw className="w-3 h-3" />
              )}
              <span>{toast.undoLabel || 'Bekor qilish'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={dismissSwipeFeedbackToast}
            className="p-1 rounded-lg text-stone-400 hover:text-white transition-colors cursor-pointer"
            aria-label="Yopish"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

// ============================================================================
// Universal SwipeToDelete Component
// ============================================================================
export interface SwipeToDeleteProps {
  /** Unique identifier for this record (used for single-open tracking & duplicate-delete lock) */
  itemId: string;
  /** Optional namespace to avoid ID collisions across tabs/modules */
  scope?: string;
  /**
   * Async or sync delete handler.
   * Return `false` or throw an Error to trigger automatic rollback + error feedback.
   */
  onDelete: (itemId: string) => Promise<boolean | void> | boolean | void;
  /** Optional undo handler shown in toast after successful deletion */
  onUndo?: () => Promise<void> | void;
  /** Disable swipe completely (e.g., lacking RBAC permissions or protected SUPER_ADMIN record) */
  disabled?: boolean;
  /** Require confirmation modal before executing delete (for critical/admin/financial items) */
  confirmRequired?: boolean;
  /** Confirmation modal title */
  confirmTitle?: string;
  /** Confirmation modal description */
  confirmMessage?: string;
  /** Confirmation button label */
  confirmLabel?: string;
  /** Cancel button label */
  cancelLabel?: string;
  /** Whether the backend performs Soft Delete / Archive (shows appropriate label & info badge) */
  isSoftDelete?: boolean;
  /** Label shown inside the red DELETE action button */
  deleteLabel?: string;
  /** Optional success toast message (if omitted, uses default or caller's own toast when silentToast=true) */
  successMessage?: string;
  /** Optional error fallback message */
  errorMessage?: string;
  /** Suppress built-in success toast if caller already triggers its own toast */
  silentSuccessToast?: boolean;
  /** Width of revealed red action area in px (default 88) */
  actionWidth?: number;
  /** Border radius class matching the wrapped card (default 'rounded-2xl') */
  roundedClassName?: string;
  /** Extra classes on outer container */
  className?: string;
  /** Children card/row */
  children: React.ReactNode;
}

export const SwipeToDelete: React.FC<SwipeToDeleteProps> = ({
  itemId,
  scope = 'global',
  onDelete,
  onUndo,
  disabled = false,
  confirmRequired = false,
  confirmTitle,
  confirmMessage,
  confirmLabel,
  cancelLabel = 'Bekor qilish',
  isSoftDelete = false,
  deleteLabel,
  successMessage,
  errorMessage,
  silentSuccessToast = false,
  actionWidth = 88,
  roundedClassName = 'rounded-2xl',
  className = '',
  children,
}) => {
  const reactId = useId();
  const compositeKey = `${scope}:${itemId}`;
  const swipeUid = `${compositeKey}:${reactId}`;

  const [offsetX, setOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isCollapsing, setIsCollapsing] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [collapsedHeight, setCollapsedHeight] = useState<number | undefined>(undefined);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const startOffsetRef = useRef(0);
  const startTimeRef = useRef(0);
  const lockAxisRef = useRef<'none' | 'horizontal' | 'vertical'>('none');
  const didDragHorizontallyRef = useRef(false);
  const isPointerActiveRef = useRef(false);
  const offsetXRef = useRef(0);
  offsetXRef.current = offsetX;

  // Subscribe to global single-open-item coordinator
  useEffect(() => {
    return swipeCoordinator.subscribe((activeId) => {
      if (activeId !== swipeUid && offsetXRef.current !== 0) {
        setOffsetX(0);
      }
    });
  }, [swipeUid]);

  // Clean up active registration on unmount
  useEffect(() => {
    return () => {
      if (swipeCoordinator.getActive() === swipeUid) {
        swipeCoordinator.setActive(null);
      }
    };
  }, [swipeUid]);

  const closeSwipe = useCallback(() => {
    setOffsetX(0);
    if (swipeCoordinator.getActive() === swipeUid) {
      swipeCoordinator.setActive(null);
    }
  }, [swipeUid]);

  const openSwipe = useCallback(() => {
    setOffsetX(-actionWidth);
    swipeCoordinator.setActive(swipeUid);
    telegramService.haptic('light');
  }, [actionWidth, swipeUid]);

  // --- Unified Drag Start / Move / End (Touch + Desktop Mouse) ---
  const beginGesture = useCallback(
    (clientX: number, clientY: number) => {
      if (disabled || isDeleting || isCollapsing) return;
      startXRef.current = clientX;
      startYRef.current = clientY;
      startOffsetRef.current = offsetXRef.current;
      startTimeRef.current = performance.now();
      lockAxisRef.current = 'none';
      didDragHorizontallyRef.current = false;
      isPointerActiveRef.current = true;
    },
    [disabled, isDeleting, isCollapsing]
  );

  const moveGesture = useCallback(
    (clientX: number, clientY: number, preventDefault?: () => void) => {
      if (!isPointerActiveRef.current || disabled || isDeleting || isCollapsing) return;

      const dx = clientX - startXRef.current;
      const dy = clientY - startYRef.current;

      if (lockAxisRef.current === 'none') {
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);
        if (absX < 8 && absY < 8) return;

        // Vertical scroll takes strict priority so scrolling lists never stutters
        if (absY > absX * 1.05) {
          lockAxisRef.current = 'vertical';
          isPointerActiveRef.current = false;
          if (offsetXRef.current !== 0) {
            closeSwipe();
          }
          return;
        }

        // Only engage horizontal swipe if dragging left OR closing an already-open swipe
        if (dx < 0 || startOffsetRef.current < 0) {
          lockAxisRef.current = 'horizontal';
          didDragHorizontallyRef.current = true;
          setIsDragging(true);
          // Close any other open row immediately
          if (swipeCoordinator.getActive() && swipeCoordinator.getActive() !== swipeUid) {
            swipeCoordinator.setActive(swipeUid);
          }
        } else {
          lockAxisRef.current = 'vertical';
          isPointerActiveRef.current = false;
          return;
        }
      }

      if (lockAxisRef.current === 'horizontal') {
        if (preventDefault) preventDefault();
        let nextX = startOffsetRef.current + dx;
        if (nextX > 0) {
          nextX = 0;
        } else if (nextX < -actionWidth) {
          // Subtle iOS rubber-band resistance beyond actionWidth
          const over = -actionWidth - nextX;
          nextX = -actionWidth - Math.min(28, over * 0.25);
        }
        setOffsetX(nextX);
      }
    },
    [actionWidth, closeSwipe, disabled, isCollapsing, isDeleting, swipeUid]
  );

  const endGesture = useCallback(() => {
    if (!isPointerActiveRef.current && lockAxisRef.current !== 'horizontal') return;
    const wasHorizontal = lockAxisRef.current === 'horizontal';
    isPointerActiveRef.current = false;
    lockAxisRef.current = 'none';
    setIsDragging(false);

    if (!wasHorizontal) return;

    const currentX = offsetXRef.current;
    const elapsed = Math.max(1, performance.now() - startTimeRef.current);
    const velocityX = (currentX - startOffsetRef.current) / elapsed; // px/ms

    const shouldOpen =
      (velocityX < -0.35 && currentX < -18) ||
      (velocityX <= 0.35 && currentX <= -(actionWidth * 0.45));

    if (shouldOpen) {
      openSwipe();
    } else {
      closeSwipe();
    }
  }, [actionWidth, closeSwipe, openSwipe]);

  // Touch event handlers (primary for iOS, Android & Telegram Mini App)
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    beginGesture(t.clientX, t.clientY);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    moveGesture(t.clientX, t.clientY);
  };

  const handleTouchEnd = () => {
    endGesture();
  };

  // Mouse pointer handlers (so desktop/tablet users can also swipe cleanly)
  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    // Ignore drag start on native form inputs/buttons unless user drags horizontally
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    beginGesture(e.clientX, e.clientY);

    const onWindowMouseMove = (ev: MouseEvent) => {
      moveGesture(ev.clientX, ev.clientY, () => ev.preventDefault());
    };
    const onWindowMouseUp = () => {
      window.removeEventListener('mousemove', onWindowMouseMove);
      window.removeEventListener('mouseup', onWindowMouseUp);
      endGesture();
    };
    window.addEventListener('mousemove', onWindowMouseMove);
    window.addEventListener('mouseup', onWindowMouseUp);
  };

  // Prevent accidental click on card right after finishing a horizontal drag or when closing an open swipe
  const handleContentClickCapture = (e: React.MouseEvent) => {
    if (didDragHorizontallyRef.current) {
      didDragHorizontallyRef.current = false;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (offsetXRef.current < -10) {
      e.preventDefault();
      e.stopPropagation();
      closeSwipe();
    }
  };

  // Execute actual delete with duplicate guard, collapse animation & optimistic rollback on error
  const executeDelete = useCallback(async () => {
    if (disabled || isDeleting || globalInFlightDeleteIds.has(compositeKey)) return;

    globalInFlightDeleteIds.add(compositeKey);
    setIsDeleting(true);
    setShowConfirmModal(false);
    telegramService.haptic('warning');

    // Capture current height for smooth height-collapse animation
    const currentElHeight = containerRef.current?.getBoundingClientRect().height;
    if (currentElHeight && currentElHeight > 0) {
      setCollapsedHeight(currentElHeight);
    }

    // Start smooth collapse animation
    requestAnimationFrame(() => {
      setIsCollapsing(true);
    });

    // Small visual settle so user sees smooth slide-out while API runs
    const animDelay = new Promise((resolve) => setTimeout(resolve, 210));

    try {
      const [result] = await Promise.all([Promise.resolve(onDelete(itemId)), animDelay]);
      if (result === false) {
        throw new Error(errorMessage || 'O‘chirib bo‘lmadi');
      }

      if (swipeCoordinator.getActive() === swipeUid) {
        swipeCoordinator.setActive(null);
      }

      if (!silentSuccessToast || onUndo) {
        showSwipeFeedbackToast({
          type: 'success',
          message:
            successMessage ||
            (isSoftDelete ? 'Element xavfsiz arxivlandi' : 'Muvaffaqiyatli o‘chirildi'),
          undoLabel: 'Bekor qilish',
          onUndo,
        });
      }
    } catch (err: any) {
      // Rollback visual state cleanly on API failure
      setIsCollapsing(false);
      setCollapsedHeight(undefined);
      setOffsetX(0);
      if (swipeCoordinator.getActive() === swipeUid) {
        swipeCoordinator.setActive(null);
      }
      showSwipeFeedbackToast({
        type: 'error',
        message:
          err?.message ||
          errorMessage ||
          'O‘chirishda xatolik yuz berdi. Ma’lumot qayta tiklandi.',
      });
    } finally {
      setIsDeleting(false);
      globalInFlightDeleteIds.delete(compositeKey);
    }
  }, [
    compositeKey,
    disabled,
    errorMessage,
    isDeleting,
    isSoftDelete,
    itemId,
    onDelete,
    onUndo,
    silentSuccessToast,
    successMessage,
    swipeUid,
  ]);

  const handleDeleteButtonClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (disabled || isDeleting || globalInFlightDeleteIds.has(compositeKey)) return;

    if (confirmRequired) {
      setShowConfirmModal(true);
    } else {
      executeDelete();
    }
  };

  if (disabled) {
    return <>{children}</>;
  }

  const resolvedDeleteLabel = deleteLabel || (isSoftDelete ? 'Arxivlash' : 'O‘chirish');
  const resolvedConfirmTitle =
    confirmTitle || (isSoftDelete ? 'Elementni arxivlaysizmi?' : 'O‘chirishni tasdiqlang');
  const resolvedConfirmMessage =
    confirmMessage ||
    (isSoftDelete
      ? 'Bu yozuv faol ro‘yxatdan yashiriladi, lekin moliyaviy va statistik tarix to‘liq saqlanib qoladi.'
      : 'Tanlangan element ro‘yxatdan o‘chiriladi.');
  const resolvedConfirmBtn = confirmLabel || (isSoftDelete ? 'Ha, arxivlash' : 'Ha, o‘chirish');

  const revealProgress = Math.min(1, Math.abs(offsetX) / actionWidth);

  return (
    <>
      <div
        ref={containerRef}
        data-swipe-item-id={itemId}
        data-swipe-scope={scope}
        className={`relative overflow-hidden select-none ${roundedClassName} ${className}`}
        style={{
          maxHeight: isCollapsing ? 0 : collapsedHeight !== undefined ? collapsedHeight + 8 : undefined,
          opacity: isCollapsing ? 0 : 1,
          marginTop: isCollapsing ? 0 : undefined,
          marginBottom: isCollapsing ? 0 : undefined,
          transition: isCollapsing
            ? 'max-height 220ms cubic-bezier(0.32, 0.72, 0, 1), opacity 180ms ease-out, margin 220ms ease-out'
            : undefined,
        }}
      >
        {/* Red iOS Action Tray Revealed Behind Foreground Card */}
        <div
          className={`absolute inset-y-0 right-0 flex items-stretch justify-end bg-red-600 ${roundedClassName}`}
          style={{
            width: `${actionWidth + 24}px`,
            opacity: revealProgress > 0.04 ? 1 : 0,
            pointerEvents: offsetX <= -actionWidth * 0.5 ? 'auto' : 'none',
            transition: isDragging ? 'none' : 'opacity 160ms ease-out',
          }}
        >
          <button
            type="button"
            disabled={isDeleting}
            onClick={handleDeleteButtonClick}
            data-swipe-delete-btn={itemId}
            aria-label={resolvedDeleteLabel}
            className="h-full flex flex-col items-center justify-center gap-1 bg-red-600 hover:bg-red-700 active:bg-red-800 text-white font-bold text-[11px] px-2 transition-colors cursor-pointer disabled:opacity-70"
            style={{ width: `${actionWidth}px` }}
          >
            {isDeleting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : isSoftDelete ? (
              <Archive className="w-4 h-4 stroke-[2.3]" />
            ) : (
              <Trash2 className="w-4 h-4 stroke-[2.3]" />
            )}
            <span className="leading-none tracking-tight">{resolvedDeleteLabel}</span>
          </button>
        </div>

        {/* Foreground Interactive Card Wrapper */}
        <div
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
          onMouseDown={handleMouseDown}
          onClickCapture={handleContentClickCapture}
          className="relative z-10 w-full"
          style={{
            touchAction: 'pan-y',
            transform: isCollapsing
              ? 'translate3d(-100%, 0, 0)'
              : `translate3d(${offsetX}px, 0, 0)`,
            willChange: isDragging || isCollapsing ? 'transform' : 'auto',
            transition: isDragging
              ? 'none'
              : 'transform 240ms cubic-bezier(0.32, 0.72, 0, 1)',
          }}
        >
          {children}
        </div>
      </div>

      {/* Confirmation Modal (Portal — never clipped by overflow-hidden or transform) */}
      {showConfirmModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[130] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
            onClick={() => {
              setShowConfirmModal(false);
              closeSwipe();
            }}
          >
            <div
              className="bg-white dark:bg-stone-900 rounded-3xl p-5 max-w-xs w-full text-center space-y-3.5 shadow-2xl border border-stone-200 dark:border-stone-800 animate-in zoom-in-95 duration-150"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-12 h-12 rounded-2xl bg-red-50 dark:bg-red-950/50 text-red-600 flex items-center justify-center mx-auto border border-red-100 dark:border-red-900/50">
                {isSoftDelete ? (
                  <Archive className="w-6 h-6" />
                ) : (
                  <AlertTriangle className="w-6 h-6" />
                )}
              </div>

              <div className="space-y-1.5">
                <h3 className="font-heading font-extrabold text-sm text-stone-900 dark:text-white">
                  {resolvedConfirmTitle}
                </h3>
                <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
                  {resolvedConfirmMessage}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setShowConfirmModal(false);
                    closeSwipe();
                  }}
                  className="py-2.5 bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 font-bold rounded-xl text-xs transition-colors cursor-pointer"
                >
                  {cancelLabel}
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={executeDelete}
                  className="py-2.5 bg-red-600 hover:bg-red-700 active:scale-[0.98] text-white font-bold rounded-xl text-xs shadow-md shadow-red-600/25 flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-60"
                >
                  {isDeleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{resolvedConfirmBtn}</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
