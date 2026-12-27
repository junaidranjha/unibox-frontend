'use client';

import { useLayoutEffect, useRef } from 'react';
import { Toaster } from 'sonner';
import { useInboxStore } from '@/lib/stores/inbox.store';
import { DETAILS_OVERLAY, ONE_COLUMN } from '@/lib/stores/ui.store';

/** Short messages such as "Saved". What is below or above them makes room, so they lie on nothing. */
export function Notices(): JSX.Element {
  const section = useRef<HTMLElement>(null);
  useLayoutEffect(() => (section.current ? seat(section.current) : undefined), []);

  return (
    <Toaster
      ref={section}
      position="bottom-center"
      expand
      visibleToasts={2}
      toastOptions={{
        style: {
          background: 'var(--menu-solid)',
          color: 'var(--ink)',
          border: 0,
          borderRadius: 12,
          boxShadow: 'inset 0 0 0 1px var(--line), var(--shadow-lift)',
          fontFamily: 'inherit',
        },
      }}
    />
  );
}

/** Chat toolbar, with some air below it. */
const TOOLBAR = 58;
/** A phone on its side has as little height as one with its keyboard open. */
const LITTLE_HEIGHT = 500;
const WIDTH = 420;
const ROOMS = ['--room-above', '--room-below', '--room-page', '--room-window'];

/**
 * Where notices stand (the looks are in app.css):
 * - in a chat between the toolbar and the messages. With little height as one line right above the reply box,
 *   or below the toolbar if the details lie over the chat
 * - beside the list where a chat would open, if there is room for both, else below the list or the page
 * - with a window open at the bottom of the screen, or at the top if the keyboard is open
 */
function seat(section: HTMLElement): () => void {
  const root = document.documentElement;
  const view = window.visualViewport;
  let watched: Element | null = null;
  const isWriting = (): boolean => useInboxStore.getState().isWriting;

  function place(): void {
    const list = section.querySelector<HTMLElement>('[data-sonner-toaster]');
    const messages = document.querySelector('.messages');
    const chat = document.querySelector('.chat'); // on a phone it is hidden until one is open
    const area = list && (messages ?? (chat?.clientWidth ? chat : document.querySelector('.chat-rows, .page-body')));
    const isWindowOpen = !!document.querySelector('[data-window]');
    // An iPhone lays its keyboard over the page. Zooming in also makes the view smaller.
    const keyboard = view?.scale === 1 ? Math.max(0, innerHeight - view.offsetTop - view.height) : 0;
    const isTyping = keyboard > 100; // less is a scroll bar
    const isLow = innerHeight < LITTLE_HEIGHT;
    const isLine = isWindowOpen ? isLow && isTyping : !!messages && (isLow || (isWriting() && matchMedia(ONE_COLUMN).matches));
    root.toggleAttribute('data-notice-line', !!list && isLine); // changes the height
    const height = list?.offsetHeight ?? 0;

    const give = (room?: string, size = 0): void =>
      ROOMS.forEach((name) =>
        name === room && height ? root.style.setProperty(name, `${size}px`) : root.style.removeProperty(name),
      );
    let top = innerHeight - keyboard - height - 8;
    if (isWindowOpen) {
      give('--room-window', height);
      if (isTyping) top = view!.offsetTop + 8;
    } else if (isLine && !(document.querySelector('.details') && matchMedia(DETAILS_OVERLAY).matches)) {
      give('--room-below', height + 4);
      top = messages!.getBoundingClientRect().bottom + 4;
    } else if (messages) {
      give('--room-above', TOOLBAR + height + 6);
      top = messages.getBoundingClientRect().top - height - 6;
    } else if (area && area !== chat) {
      give('--room-page', keyboard + height + 16);
      top = area.getBoundingClientRect().bottom + 8;
    } else give();
    if (list) {
      const across = (!isWindowOpen && area ? area : root).getBoundingClientRect();
      const width = Math.min(WIDTH, across.width - 28);
      Object.assign(list.style, { top: `${top}px`, left: `${across.left + (across.width - width) / 2}px`, width: `${width}px` });
    }

    if (area === watched) return;
    sizes.disconnect();
    if (area) sizes.observe(area);
    watched = area;
  }

  const sizes = new ResizeObserver(place);
  const changes = new MutationObserver(place);
  changes.observe(document.body, { childList: true, subtree: true });
  window.addEventListener('resize', place);
  view?.addEventListener('resize', place);
  view?.addEventListener('scroll', place);
  // What this moves on the page is measured again when it has moved.
  const stopFollowing = useInboxStore.subscribe((now, before) => now.isWriting !== before.isWriting && place());
  // Using a notice leaves the cursor in the reply box.
  const keepCursor = (e: MouseEvent): void => {
    if (isWriting()) e.preventDefault();
  };
  section.addEventListener('mousedown', keepCursor);
  place();

  return () => {
    sizes.disconnect();
    changes.disconnect();
    stopFollowing();
    window.removeEventListener('resize', place);
    view?.removeEventListener('resize', place);
    view?.removeEventListener('scroll', place);
    section.removeEventListener('mousedown', keepCursor);
    root.removeAttribute('data-notice-line');
    ROOMS.forEach((name) => root.style.removeProperty(name));
  };
}
