'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { useActivity } from '@/lib/hooks/use-activity';
import { useIgnoreStrayDrops } from '@/lib/hooks/use-file-drop';
import { useCounts } from '@/lib/hooks/use-inbox-data';
import { useLiveAlerts } from '@/lib/hooks/use-live-alerts';
import { useSendGuard } from '@/lib/hooks/use-send-guard';
import { useSocket } from '@/lib/hooks/use-socket';
import { refreshRole } from '@/lib/api/client';
import { undoLast } from '@/lib/undo';
import { APP_NAME } from '@/lib/brand';

/** Things that run on every screen while someone is signed in. */
export function SocketBridge(): null {
  useSocket();
  useSendGuard();
  useIgnoreStrayDrops();
  useActivity();
  useLiveAlerts();
  const pathname = usePathname();
  const waiting = useCounts()?.attention ?? 0;

  useEffect(() => {
    document.title = waiting > 0 ? `(${waiting}) ${APP_NAME}` : APP_NAME;
  }, [waiting, pathname]); // Next resets the title on navigation

  useEffect(() => {
    const onFocus = (): void => void refreshRole();
    onFocus(); // the saved role can be from days ago
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key.toLowerCase() !== 'z' || !(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return;
      // In a text field the shortcut belongs to the text.
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea, [contenteditable]')) return;
      if (undoLast()) e.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return null;
}
