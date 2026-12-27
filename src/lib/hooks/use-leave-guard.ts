import { useEffect, useState } from 'react';

/**
 * Asks before a link leaves a page with unsaved changes. Returns where the link goes while the question is open.
 * The browser asks by itself before the tab closes. Its back button cannot be stopped, so keep the changes too.
 */
export function useLeaveGuard(isDirty: boolean): [href: string | null, setHref: (href: string | null) => void] {
  const [href, setHref] = useState<string | null>(null);
  useEffect(() => {
    if (!isDirty) return;
    const onClose = (e: BeforeUnloadEvent): void => e.preventDefault();
    const onClick = (e: MouseEvent): void => {
      const link = e.target instanceof Element && e.target.closest<HTMLAnchorElement>('a[href]');
      const opensElsewhere = e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey;
      if (!link || link.target || link.origin !== window.location.origin || opensElsewhere) return;
      e.preventDefault();
      e.stopPropagation();
      setHref(link.pathname + link.search + link.hash);
    };
    window.addEventListener('beforeunload', onClose);
    window.addEventListener('click', onClick, true); // before the router
    return () => {
      window.removeEventListener('beforeunload', onClose);
      window.removeEventListener('click', onClick, true);
    };
  }, [isDirty]);
  return [href, setHref];
}
