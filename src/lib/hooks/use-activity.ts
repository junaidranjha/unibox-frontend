import { useEffect } from 'react';
import { meApi } from '@/lib/api/endpoints';

const EVERY_MS = 60_000;

/**
 * Tells the server that this person is here, after a real click or key and once a minute at most. An open
 * tab that nobody touches says nothing, so that somebody who walked away counts as away.
 */
export function useActivity(): void {
  useEffect(() => {
    let toldAt = 0;
    const onActive = (e: Event): void => {
      if (!e.isTrusted || Date.now() - toldAt < EVERY_MS) return;
      toldAt = Date.now();
      // The next click tries again. Nobody needs to know that this one got lost.
      meApi.active(Intl.DateTimeFormat().resolvedOptions().timeZone).catch(() => undefined);
    };
    const events = ['pointerdown', 'keydown'];
    for (const name of events) window.addEventListener(name, onActive, { capture: true, passive: true });
    return () => {
      for (const name of events) window.removeEventListener(name, onActive, { capture: true });
    };
  }, []);
}
