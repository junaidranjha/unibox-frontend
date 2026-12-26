import { useEffect, useRef } from 'react';

const HOLD_MS = 500;
/** A finger is never quite still. */
const MAX_MOVE = 9;
/** The click, and on some phones the menu event, that still follow a long press. */
const AFTER_MS = 900;

interface LongPress {
  onPointerDown: (e: React.PointerEvent) => void;
  onPointerMove: (e: React.PointerEvent) => void;
  onPointerUp: () => void;
  onPointerCancel: () => void;
  onClickCapture: (e: React.MouseEvent) => void;
  /** Whether a long press was handled just now. */
  wasPressed: () => boolean;
}

/** Press and hold does what a right-click does. An iPhone has no event for it. */
export function useLongPress(onHold: (target: HTMLElement, at: { x: number; y: number }) => void): LongPress {
  const latest = useRef(onHold);
  latest.current = onHold;
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const from = useRef({ x: 0, y: 0 });
  const heldAt = useRef(0);
  const stop = (): void => clearTimeout(timer.current);
  useEffect(() => stop, []);
  const wasPressed = (): boolean => Date.now() - heldAt.current < AFTER_MS;

  return {
    onPointerDown: (e) => {
      stop();
      heldAt.current = 0;
      if (e.pointerType !== 'touch' || !e.isPrimary) return;
      const target = e.target as HTMLElement;
      from.current = { x: e.clientX, y: e.clientY };
      timer.current = setTimeout(() => {
        heldAt.current = Date.now();
        latest.current(target, from.current);
      }, HOLD_MS);
    },
    onPointerMove: (e) => {
      if (Math.hypot(e.clientX - from.current.x, e.clientY - from.current.y) > MAX_MOVE) stop();
    },
    onPointerUp: () => {
      stop();
      if (heldAt.current) heldAt.current = Date.now(); // however long they held it
    },
    onPointerCancel: stop, // it became scrolling
    onClickCapture: (e) => {
      if (!wasPressed()) return;
      e.preventDefault();
      e.stopPropagation();
    },
    wasPressed,
  };
}
