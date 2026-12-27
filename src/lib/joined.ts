import type { QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { ApprovedForChat, Conversation } from '@/types/api';
import { refetchLatest } from './api/cache';
import { dropConversation, loadedConversations, refetchLists, type ConversationPages } from './api/conversations';
import { conversationsApi } from './api/endpoints';
import { apiErrorStatus } from './api/errors';
import { fetchLatest, messagesKey } from './api/messages';
import { approvedForKey } from './approved';
import { contactName } from './format';
import { ASK_TEXT } from './hidden-number';
import { holdBack, joinQueues } from './outbox';
import { useAuthStore } from './stores/auth.store';
import { useInboxStore } from './stores/inbox.store';
import { cancelUndo, givenToast } from './undo';

const CHAT_GONE = 'This chat was joined with an older one of the same customer.';

/** What this person wrote in a chat and did not send, or what did not leave. */
export function unsentIn(
  { drafts, noteDrafts, asks, files, outbox }: Pick<ReturnType<typeof useInboxStore.getState>, 'drafts' | 'noteDrafts' | 'asks' | 'files' | 'outbox'>,
  id: string,
): { text: string; fileNames: string[] } {
  const failed = outbox.filter((m) => m.conversationId === id && m.error);
  const ask = asks[id]?.trim() === ASK_TEXT ? undefined : asks[id];
  return {
    text: [...failed.map((m) => m.text), drafts[id], noteDrafts[id], ask].flatMap((t) => (t?.trim() ? [t.trim()] : [])).join('\n'),
    fileNames: [...failed.map((m) => m.file?.name), files[id]?.name].flatMap((name) => name ?? []),
  };
}

/** For the notice about a chat that somebody can no longer see: the way to what they had not sent there. It is the only one, so it stays. */
export function showUnsent(id: string): { duration: number; closeButton: true; action: { label: string; onClick: () => void } } | undefined {
  const { text, fileNames } = unsentIn(useInboxStore.getState(), id);
  if (!text && fileNames.length === 0) return undefined;
  return { duration: Infinity, closeButton: true, action: { label: 'Show what I wrote', onClick: () => useInboxStore.getState().setSelected(id) } };
}

export function forgetUnsent(id: string): void {
  useInboxStore.setState((s) => ({
    drafts: { ...s.drafts, [id]: '' },
    noteDrafts: { ...s.noteDrafts, [id]: '' },
    asks: { ...s.asks, [id]: undefined },
    files: { ...s.files, [id]: undefined },
    quotes: { ...s.quotes, [id]: undefined },
    approvedForms: { ...s.approvedForms, [id]: undefined },
    blankValues: { ...s.blankValues, [id]: undefined },
    outbox: s.outbox.filter((m) => m.conversationId !== id || !m.error),
  }));
}

/** Dialogs about a chat that no longer exists. */
function closeDialogs(id: string): void {
  const { handOver, choosing } = useInboxStore.getState();
  if (![handOver?.conversation, choosing].some((c) => c?.id === id)) return;
  useInboxStore.setState({ handOver: null, choosing: null });
  toast.message(CHAT_GONE);
}

function forget(qc: QueryClient, id: string): void {
  cancelUndo(id);
  toast.dismiss(givenToast(id));
  closeDialogs(id);
  dropConversation(qc, id);
  refetchLists(qc);
}

/** Where the cursor will be in the joined text. Null when this person was not writing in that chat. */
function placeOf(gone: string, into: string): ReturnType<typeof useInboxStore.getState>['writingOn'] {
  const { selectedConversationId, drafts, noteDrafts } = useInboxStore.getState();
  const box = document.getElementById('message-text');
  if (selectedConversationId !== gone || !(box instanceof HTMLTextAreaElement)) return null;
  const mode = box.dataset.mode === 'note' ? 'note' : 'reply';
  const before = (mode === 'note' ? noteDrafts : drafts)[into] ?? '';
  if (!before.trim()) return { conversationId: into, mode, start: box.selectionStart, end: box.selectionEnd };
  if (!box.value.trim()) return { conversationId: into, mode, start: before.length, end: before.length };
  const added = before.length + 1;
  return { conversationId: into, mode, start: added + box.selectionStart, end: added + box.selectionEnd };
}

export const JOINING = 'Joining two chats of this customer…';
/** What the page knows about the number, the time to answer and who has the chat can be out of date. */
export const useIsJoining = (id: string): boolean => useInboxStore((s) => s.joining === id);

/** After this the page says that it is still loading the other chat. */
const SLOW_MS = 600;
/** The other chat is shown without its messages when they take this much longer. */
const MESSAGES_MS = 1_000;
const MAX_PAUSE_MS = 10_000;
const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

/** The chat with this id. An old link leads to the chat that it was joined to, which is opened then. */
export async function loadChat(qc: QueryClient, id: string): Promise<Conversation> {
  const chat = await conversationsApi.get(id);
  if (chat.id === id) return chat;
  // Also when it was joined while this window was offline.
  qc.setQueryData(['conversation', chat.id], chat);
  const shown = qc.getQueryData<Conversation>(['conversation', id]);
  followJoined(qc, id, chat.id);
  return shown ?? chat;
}

const following = new Set<string>();

/**
 * The chat goes on in another one that this person can see. What they were writing goes with them. The open chat
 * stays on screen until the other one has loaded, so that they can write on. What they send meanwhile waits for it.
 */
export function followJoined(qc: QueryClient, gone: string, into: string): void {
  if (following.has(gone)) return;
  const isOpen = (): boolean => useInboxStore.getState().selectedConversationId === gone;
  if (!isOpen() || !qc.getQueryData(['conversation', gone])) {
    moveTo(qc, gone, into);
    return;
  }
  following.add(gone);
  let stop = (): void => undefined;
  const left = new Promise<string>((done) => {
    stop = useInboxStore.subscribe((s) => s.selectedConversationId !== gone && done(into));
  });
  const slow = setTimeout(() => useInboxStore.setState({ joining: gone }), SLOW_MS);
  const moved = Promise.race([left, loadJoined(qc, into, isOpen)])
    .then((now) => (now ? moveTo(qc, gone, now) : loseJoined(qc, gone, useAuthStore.getState().user?.id)))
    .finally(() => {
      stop();
      clearTimeout(slow);
      useInboxStore.setState((s) => (s.joining === gone ? { joining: null } : s));
      following.delete(gone);
    });
  holdBack(gone, moved);
}

/**
 * Tries until it is there, or nobody waits for it any more. Returns its id: it can have been joined to a third one
 * since. Null when this person may not see it after all.
 */
async function loadJoined(qc: QueryClient, into: string, isWaiting: () => boolean): Promise<string | null> {
  const messages = qc.fetchQuery({ queryKey: messagesKey(into), queryFn: () => fetchLatest(qc, into) }).catch(() => undefined);
  for (let wait = 1_000; isWaiting(); wait = Math.min(2 * wait, MAX_PAUSE_MS)) {
    try {
      // An answer from just now is good enough (see loadChat).
      const chat = await qc.fetchQuery({ queryKey: ['conversation', into], queryFn: () => conversationsApi.get(into), staleTime: 1_000 });
      if (chat.id !== into) {
        qc.removeQueries({ queryKey: ['conversation', into] });
        qc.setQueryData(['conversation', chat.id], chat);
        return chat.id;
      }
      await Promise.race([messages, pause(MESSAGES_MS)]);
      return into;
    } catch (err) {
      if ([403, 404].includes(apiErrorStatus(err) ?? 0)) return null;
      await pause(wait);
    }
  }
  return into;
}

/** In one step, so that the reply box never goes away. */
function moveTo(qc: QueryClient, gone: string, into: string): void {
  const before = useInboxStore.getState();
  const both = (texts: Record<string, string>): Record<string, string> => ({
    ...texts,
    [gone]: '',
    [into]: [texts[into], texts[gone]].filter((t) => t?.trim()).join('\n'),
  });
  const { files, quotes, approvedForms: forms, blankValues, outbox, continues, selectedConversationId: open, failure } = before;
  const lost = files[into] && files[gone];
  const writingOn = placeOf(gone, into);
  joinQueues(gone, into);
  // Else the form of an approved message would go away until the server says what the joined chat can get.
  const usable = qc.getQueryData<ApprovedForChat>(approvedForKey(gone));
  if (usable && !qc.getQueryData(approvedForKey(into))) qc.setQueryData(approvedForKey(into), usable);
  if (usable) refetchLatest(qc, approvedForKey(into));
  const last = open === gone ? gone : into; // the form that was filled in last stays
  const other = open === gone ? into : gone;
  useInboxStore.setState({
    drafts: both(before.drafts),
    noteDrafts: both(before.noteDrafts),
    asks: { ...before.asks, [gone]: undefined }, // the number is known now
    ...(writingOn && { writingOn }),
    files: { ...files, [gone]: undefined, [into]: files[into] ?? files[gone] },
    quotes: { ...quotes, [gone]: undefined, [into]: quotes[into] ?? (before.drafts[into]?.trim() ? undefined : quotes[gone]) },
    approvedForms: { ...forms, [gone]: undefined, [into]: forms[last] ?? forms[other] },
    blankValues: { ...blankValues, [gone]: undefined, [into]: { ...blankValues[other], ...blankValues[last] } },
    putBack: Object.fromEntries(
      Object.entries(before.putBack).map(([id, p]) => [id, p?.conversationId === gone ? { ...p, conversationId: into } : p]),
    ),
    outbox: outbox.map((m) => (m.conversationId === gone ? { ...m, conversationId: into } : m)),
    ...(open === gone && { selectedConversationId: into, continues: { ...continues, [into]: continues[gone] ?? gone } }),
    ...(failure?.conversationId === gone && { failure: { ...failure, conversationId: into } }),
  });
  if (lost) toast.message(`“${lost.name}” was not kept, because the other chat has a file already. Choose it again.`);
  forget(qc, gone);
}

/** The chat went to a colleague. Nothing goes out from here any more, and what was written stays to be copied. */
export function loseJoined(qc: QueryClient, gone: string, viewerId: string | undefined): void {
  const inbox = useInboxStore.getState();
  const isOpen = inbox.selectedConversationId === gone;
  const chat =
    qc.getQueryData<Conversation>(['conversation', gone]) ??
    qc.getQueriesData<ConversationPages>({ queryKey: ['conversations'] }).flatMap(([, list]) => loadedConversations(list)).find((c) => c.id === gone);
  const unsent = showUnsent(gone);
  useInboxStore.setState((s) => ({ joinedAway: [...s.joinedAway.filter((id) => id !== gone), gone] }));
  forget(qc, gone);
  // For everybody else on this number the chat just left the list.
  if (isOpen || !(unsent || chat?.assignment?.userId === viewerId)) return;
  toast.message(`${chat ? `The chat with ${contactName(chat.contact)}` : 'A chat of yours'} was joined with an older one`, {
    id: `joined-${gone}`,
    description: 'It is the same customer, and a colleague has it now.',
    ...unsent,
  });
}
