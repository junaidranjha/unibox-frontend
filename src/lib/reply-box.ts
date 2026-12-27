import { useInboxStore } from './stores/inbox.store';

/** What stands where people write, for the keyboard. */

/** The title in place of the reply box, once the 24 hours are over. */
export const CLOSED_ID = 'reply-closed';
/** The approved message that is being filled in. */
export const FORM_ID = 'approved-form';

const nextFrame = (then: () => void): void => void requestAnimationFrame(then);

/** Where filling in goes on: the first blank that is empty or too long, what still has to be said about the customer, or the button that sends. */
export function goOnInForm(): void {
  const form = document.getElementById(FORM_ID);
  const empty = [...(form?.querySelectorAll<HTMLInputElement>('.blanks input') ?? [])].find((x) => !x.value.trim() || x.ariaInvalid === 'true');
  const next = empty ?? form?.querySelector<HTMLElement>('.fill-first[data-stuck] [data-field="how"], [data-field="agreed"]:not(:checked)');
  // Only the questions can be out of sight, in a small window.
  (next ?? form?.querySelector<HTMLElement>('.send'))?.focus({ preventScroll: !form?.querySelector('.fill-first') });
}
export const focusForm = (): void => nextFrame(goOnInForm);

/** A form that has just opened. A question about the customer comes first: on a low screen the first blank would move it out of sight. */
export const focusOpenedForm = (): void =>
  nextFrame(() => {
    const how = document.getElementById(FORM_ID)?.querySelector<HTMLElement>('.fill-first [data-field="how"]');
    if (!how) return goOnInForm();
    how.focus({ preventScroll: true });
    how.closest('.fill-first')!.scrollTop = 0;
  });

export const focusClosed = (): void => nextFrame(() => document.getElementById(CLOSED_ID)?.focus());

/** A chat was opened from a window that is gone now. Once it has loaded, the keyboard goes on where people write, unless they went elsewhere. */
export function focusOpened(tries = 180): void {
  if (tries === 0 || document.activeElement !== document.body) return;
  const place = document.getElementById(CLOSED_ID) ?? document.getElementById('message-text');
  if (place) place.focus();
  else nextFrame(() => focusOpened(tries - 1));
}

/** Whether something that appears in place of the reply box of this chat is seen now. Not while somebody writes there. */
export function isInView(conversationId: string): boolean {
  const { selectedConversationId } = useInboxStore.getState();
  return selectedConversationId === conversationId && window.location.pathname.startsWith('/inbox') && document.activeElement?.id !== 'message-text';
}

/** The keyboard is where the message was sent from, or nowhere. Then it may go on elsewhere. */
export const isFree = (): boolean => {
  const at = document.activeElement;
  return !at || at === document.body || !!at.closest('.composer, .failure');
};

/** Added to what is already in the reply box, never instead of it. */
export function addToDraft(conversationId: string, text: string): void {
  const { drafts, setDraft } = useInboxStore.getState();
  const draft = drafts[conversationId]?.trimEnd() ?? '';
  if (!draft.includes(text)) setDraft(conversationId, [draft, text].filter(Boolean).join('\n'));
}
