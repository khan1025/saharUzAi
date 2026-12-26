/**
 * SAHAR.UZ Telegram WebApp Haptic Feedback Engine
 * Provides tactile feedback for key user interactions (Add to Cart, Checkout, Favorites, Tabs)
 */

export const haptic = {
  /**
   * Impact feedback for physical collisions / button taps
   */
  impact(style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft' = 'medium') {
    try {
      if (typeof window !== 'undefined' && window.Telegram?.WebApp?.HapticFeedback) {
        window.Telegram.WebApp.HapticFeedback.impactOccurred(style);
        return;
      }
      // Fallback for non-telegram browsers supporting vibration API
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        const duration = style === 'heavy' ? 25 : style === 'medium' ? 15 : 8;
        navigator.vibrate(duration);
      }
    } catch {
      // safe fallback
    }
  },

  /**
   * Notification feedback for state transitions (success, warning, error)
   */
  notification(type: 'success' | 'warning' | 'error' = 'success') {
    try {
      if (typeof window !== 'undefined' && window.Telegram?.WebApp?.HapticFeedback) {
        window.Telegram.WebApp.HapticFeedback.notificationOccurred(type);
        return;
      }
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        if (type === 'success') {
          navigator.vibrate([10, 40, 20]);
        } else if (type === 'warning') {
          navigator.vibrate([30, 50, 30]);
        } else {
          navigator.vibrate([50, 80, 50]);
        }
      }
    } catch {
      // safe fallback
    }
  },

  /**
   * Selection feedback for list scrolling, tab switching, or toggle items
   */
  selection() {
    try {
      if (typeof window !== 'undefined' && window.Telegram?.WebApp?.HapticFeedback) {
        window.Telegram.WebApp.HapticFeedback.selectionChanged();
        return;
      }
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(5);
      }
    } catch {
      // safe fallback
    }
  },
};

export const triggerHapticFeedback = (
  type:
    | 'notificationSuccess'
    | 'notificationWarning'
    | 'notificationError'
    | 'light'
    | 'medium'
    | 'heavy'
    | 'selection' = 'medium'
) => {
  if (type === 'notificationSuccess') haptic.notification('success');
  else if (type === 'notificationWarning') haptic.notification('warning');
  else if (type === 'notificationError') haptic.notification('error');
  else if (type === 'selection') haptic.selection();
  else haptic.impact(type);
};
