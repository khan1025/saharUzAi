import { useState, useEffect } from 'react';

export interface VisualViewportState {
  isKeyboardOpen: boolean;
  keyboardHeight: number;
  viewportHeight: number;
  offsetTop: number;
}

/**
 * High-precision hook for mobile keyboards, especially on iOS Safari and Telegram Mini App WebViews.
 * Uses window.visualViewport to detect exact keyboard emergence, height, and offset,
 * and sets global CSS custom variables:
 *  --app-height (window.innerHeight / visualViewport.height)
 *  --keyboard-height (height of the soft keyboard in px)
 *  --is-keyboard-open (0 or 1)
 */
export function useVisualViewport(): VisualViewportState {
  const [state, setState] = useState<VisualViewportState>({
    isKeyboardOpen: false,
    keyboardHeight: 0,
    viewportHeight: typeof window !== 'undefined' ? window.innerHeight : 0,
    offsetTop: 0,
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const setCssVars = (h: number, kHeight: number, isOpen: boolean) => {
      document.documentElement.style.setProperty('--app-height', `${h}px`);
      document.documentElement.style.setProperty('--keyboard-height', `${kHeight}px`);
      document.documentElement.style.setProperty('--is-keyboard-visible', isOpen ? '1' : '0');
    };

    const handleResizeOrScroll = () => {
      const vv = window.visualViewport;
      const windowHeight = window.innerHeight;
      const currentHeight = vv ? vv.height : windowHeight;
      const offsetTop = vv ? vv.offsetTop : 0;

      // Soft keyboard on iOS/Android typically takes at least 150px
      const diff = windowHeight - currentHeight;
      const isKeyboardOpen = diff > 150 || (vv ? window.screen.height - vv.height > 200 && diff > 100 : false);
      const keyboardHeight = isKeyboardOpen ? Math.max(0, diff) : 0;

      setCssVars(currentHeight, keyboardHeight, isKeyboardOpen);

      setState({
        isKeyboardOpen,
        keyboardHeight,
        viewportHeight: currentHeight,
        offsetTop,
      });
    };

    // Initial setup
    handleResizeOrScroll();

    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener('resize', handleResizeOrScroll);
      vv.addEventListener('scroll', handleResizeOrScroll);
    }
    window.addEventListener('resize', handleResizeOrScroll);
    window.addEventListener('orientationchange', handleResizeOrScroll);

    return () => {
      if (vv) {
        vv.removeEventListener('resize', handleResizeOrScroll);
        vv.removeEventListener('scroll', handleResizeOrScroll);
      }
      window.removeEventListener('resize', handleResizeOrScroll);
      window.removeEventListener('orientationchange', handleResizeOrScroll);
    };
  }, []);

  return state;
}
