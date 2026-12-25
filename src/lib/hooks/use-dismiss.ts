'use client';

import { useEffect, useRef } from 'react';

/**
 * Close a panel that covers the page with Escape or by pressing somewhere else. `close` decides
 * whether it does cover the page; a docked panel stays.
 */
export function useDismiss(panel: 'sidebar' | 'details', open: boolean, close: () => void): void {
  const latest = useRef(close);
  latest.current = close;

  useEffect(() => {
    if (!open) return;
    const toggle = `[data-toggles="${panel}"]`;
    // Menus and dialogs opened from the panel are drawn outside it, and close first.
    const keep = `.${panel}, ${toggle}, .menu, [role="dialog"], [data-sonner-toaster]`;

    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const inside = !!document.activeElement?.closest(`.${panel}`);
      latest.current();
      requestAnimationFrame(() => {
        if (inside && !document.querySelector(`.${panel}`)) {
          document.querySelector<HTMLElement>(toggle)?.focus();
        }
      });
    };
    const onPointerDown = (e: PointerEvent): void => {
      if (!(e.target as Element).closest(keep)) latest.current();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [panel, open]);
}
