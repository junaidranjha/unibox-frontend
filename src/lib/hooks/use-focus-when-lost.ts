import { useCallback, useEffect, useRef } from 'react';

/**
 * Closing a window gives the keyboard focus back to the button that opened it. When that button is gone, the
 * focus is on nothing, and the keyboard would start again at the top of the page. Call the result after closing.
 */
export function useFocusWhenLost(focus: () => void): () => void {
  const latest = useRef(focus);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    latest.current = focus;
  });
  useEffect(() => () => clearTimeout(timer.current), []);
  return useCallback(() => {
    timer.current = setTimeout(() => {
      if (!document.activeElement || document.activeElement === document.body) latest.current();
    }, 60);
  }, []);
}
