import { toast } from 'sonner';

const TOAST_ID = 'undo';
const UNDO_MS = 8_000;
/** A chat can disappear just before the answer to the action that made it disappear. */
const JUST_NOW_MS = 5_000;

let current: { conversationId: string; run: () => void } | null = null;
let gone = { conversationId: '', at: 0 };

/** Say what was done, with a way back for 8 seconds: the button or ⌘Z. */
export function offerUndo(conversationId: string, message: string, undo: () => void, label = 'Undo'): void {
  if (gone.conversationId === conversationId && Date.now() - gone.at < JUST_NOW_MS) {
    toast(message); // this person may no longer change it
    return;
  }
  const offer = {
    conversationId,
    run: (): void => {
      if (current !== offer) return;
      current = null;
      toast.dismiss(TOAST_ID);
      undo();
    },
  };
  const expire = (): void => {
    if (current === offer) current = null;
  };
  current = offer;
  toast(message, {
    id: TOAST_ID,
    duration: UNDO_MS,
    action: { label, onClick: offer.run },
    onAutoClose: expire,
    onDismiss: expire,
  });
}

/** Returns false when there is nothing to undo, so the browser can handle the shortcut. */
export function undoLast(): boolean {
  if (!current) return false;
  current.run();
  return true;
}

/** This person lost access to the chat, so changing it back would fail. */
export function cancelUndo(conversationId: string): void {
  gone = { conversationId, at: Date.now() };
  if (current?.conversationId !== conversationId) return;
  current = null;
  toast.dismiss(TOAST_ID);
}

/** Someone else uses this tab now. */
export function clearToasts(): void {
  current = null;
  toast.dismiss();
}

/** The notice that somebody gave this person a chat. */
export const givenToast = (conversationId: string): string => `given-${conversationId}`;
