import { useEffect, useRef } from 'react';
import { rowToFocus } from '@/components/inbox/hand-over-dialog';
import { useInboxStore } from '@/lib/stores/inbox.store';
import { ONE_COLUMN, useUiStore } from '@/lib/stores/ui.store';

const LIST = 0;
const CHAT = 1;
const DETAILS = 2;

const onPhone = (): boolean => matchMedia(ONE_COLUMN).matches;
/** What the current entry of the browser's history shows. */
const layerNow = (): number => (window.history.state as { layer?: number } | null)?.layer ?? LIST;

/** Unless something else has it already. What is covered now loses it only a moment later. */
function focusIfLost(find: () => HTMLElement | null | undefined): void {
  setTimeout(() => {
    if (!document.activeElement || document.activeElement === document.body) find()?.focus();
  }, 60);
}

/**
 * On a phone an open chat covers the list, and its details cover the chat. So there the browser's Back
 * closes the details, then the chat. For that, opening one adds an entry to the history, with the same
 * address. The first steps cover the list like a chat.
 */
export function useBackToList(chat: string | null, hasSteps: boolean): void {
  const details = useUiStore((s) => s.details);
  const layer = !chat ? (hasSteps ? CHAT : LIST) : details ? DETAILS : CHAT;
  // The layer the history is at, or on its way to: going back takes a moment.
  const at = useRef<number>(undefined);

  useEffect(() => {
    at.current ??= layerNow(); // not the list after a reload, or after coming back from another page
    if (layer > at.current && onPhone()) {
      while (at.current < layer) window.history.pushState({ layer: ++at.current }, '');
    } else if (layer < at.current) {
      // Closed in another way, such as the button in the chat: its entries are no longer needed.
      window.history.go(layer - at.current);
      at.current = layer;
    }
  }, [layer]);

  useEffect(() => {
    const onPopState = (): void => {
      const before = at.current ?? LIST;
      at.current = layerNow();
      if (at.current >= before || !onPhone()) return;
      useUiStore.getState().closeOverlay('details');
      if (at.current === LIST) {
        useInboxStore.getState().setSelected(null);
        useUiStore.getState().setStepsOpen(false);
      } else focusIfLost(() => document.querySelector<HTMLElement>('[data-toggles="details"]'));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const last = useRef(chat);
  useEffect(() => {
    const closed = last.current;
    last.current = chat;
    if (!chat && closed && onPhone()) focusIfLost(() => rowToFocus(closed));
  }, [chat]);

  const hadSteps = useRef(hasSteps);
  useEffect(() => {
    if (!hasSteps && hadSteps.current && !chat && onPhone()) {
      const find = (what: string): HTMLElement | null => document.querySelector<HTMLElement>(what);
      focusIfLost(() => find('[data-first-steps]') ?? find('.chat-list [aria-pressed]'));
    }
    hadSteps.current = hasSteps;
  }, [hasSteps, chat]);
}
