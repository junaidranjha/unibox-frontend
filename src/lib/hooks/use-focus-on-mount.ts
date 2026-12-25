import { useEffect, useRef } from 'react';

/**
 * For the title or message of a new step on the same page. The button that led here is gone, so
 * without this the keyboard and a screen reader are left at the top of the page with no news. Give
 * the element tabIndex={-1}.
 */
export function useFocusOnMount<T extends HTMLElement>(active = true): React.RefObject<T | null> {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (active) ref.current?.focus();
  }, [active]);
  return ref;
}
