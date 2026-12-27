import type { QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { ApprovedForChat, Conversation, Message, MyFirstSteps } from '@/types/api';
import { approvedForKey } from './approved';
import { patchLoaded, refetchLatest } from './api/cache';
import { patchConversation, refetchLists } from './api/conversations';
import { conversationsApi } from './api/endpoints';
import { apiErrorCode, apiErrorMessage, apiErrorStatus, otherSentId, SERVER_PROBLEM } from './api/errors';
import { contactName, firstName } from './format';
import { messagesKey, withLiveMessage, type LoadedMessages } from './api/messages';
import { focusForm, focusOpened, isFree, isInView } from './reply-box';
import { useInboxStore, type OutgoingMessage } from './stores/inbox.store';
import { offerUndo } from './undo';
import { APP_NAME } from '@/lib/brand';

/** The last send per conversation, so messages leave in the order they were written. */
const queues = new Map<string, Promise<void>>();

/** Somebody else uses this tab now. What was on its way may never be answered, and must not hold up what comes. */
export const forgetQueues = (): void => queues.clear();

/** Nothing leaves this chat before `until`, which never fails. */
export function holdBack(conversationId: string, until: Promise<void>): void {
  queues.set(conversationId, (queues.get(conversationId) ?? Promise.resolve()).then(() => until));
}

/** Two chats became one: what is written from now on leaves after what waits in either. */
export function joinQueues(gone: string, into: string): void {
  const both = Promise.all([queues.get(gone), queues.get(into)]).then(() => undefined);
  queues.delete(gone);
  queues.set(into, both);
}

/** The last approved message that left this window for each chat, and the one that waited before it. */
const mine = new Map<string, { id: string; afterId: string | null }>();
/** Our own one from a moment ago is no surprise. */
function known(conversationId: string, afterId: string | null | undefined): string | null {
  const before = mine.get(conversationId);
  return before && before.afterId === (afterId ?? null) ? before.id : (afterId ?? null);
}

/** The server had just joined the chat to another one and sent nothing. By the next request it knows where the message belongs. */
const wasJoined = (err: unknown): boolean => apiErrorCode(err) === 'CHAT_JOINED';
/** More than one join in a row is very rare already. */
const TRIES_WHEN_JOINED = 3;

/** Longer than the slowest upload that can be ahead in the queue. */
const MAX_WAIT_MS = 6 * 60_000;

/** Show a message at once and send it in the background. */
export function sendMessage(
  qc: QueryClient,
  message: Pick<OutgoingMessage, 'conversationId' | 'text' | 'file' | 'quote' | 'asksForNumber' | 'approved'>,
): void {
  // randomUUID exists only on https and localhost.
  const clientId =
    globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
  // What was put back from here into the reply box is on its way now.
  useInboxStore.setState(({ putBack }) => ({
    putBack: Object.fromEntries(
      Object.entries(putBack).map(([id, p]) => [id, p?.conversationId === message.conversationId ? { ...p, isSent: true } : p]),
    ),
  }));
  deliver(qc, { ...message, clientId, createdAt: new Date().toISOString() });
}

/** Send, or send again after a failed request: the server knows the clientId and never doubles it. */
export function deliver(qc: QueryClient, message: OutgoingMessage): void {
  useInboxStore.getState().putOutgoing({ ...message, error: undefined, refused: undefined });
  const previous = queues.get(message.conversationId) ?? Promise.resolve();
  const queuedAt = Date.now();
  const current = previous
    .then(() => post(qc, message, queuedAt))
    .finally(() => {
      if (queues.get(message.conversationId) === current) queues.delete(message.conversationId);
    });
  queues.set(message.conversationId, current);
}

async function post(qc: QueryClient, message: OutgoingMessage, queuedAt: number, triesLeft = TRIES_WHEN_JOINED): Promise<void> {
  const { clientId, text, file, quote, asksForNumber, approved } = message;
  const replyTo = quote?.message?.id;
  // Its chat can have been joined to another one meanwhile.
  const waiting = (): OutgoingMessage | undefined => useInboxStore.getState().outbox.find((m) => m.clientId === clientId);
  const { conversationId } = waiting() ?? {};
  if (!conversationId) return; // signed out meanwhile
  if (Date.now() - queuedAt > MAX_WAIT_MS) {
    // The computer slept. What was right to say then may not be now, so the person decides.
    fail({ ...message, conversationId }, 'It waited too long to be sent.');
    return;
  }
  try {
    const sent = approved
      ? await sendApproved(qc, conversationId, { clientId, text, approved })
      : file
        ? await conversationsApi.sendFile(conversationId, { file, caption: text, clientId, replyTo })
        : await conversationsApi.send(conversationId, { text, clientId, replyTo, asksForNumber });
    reportFailure(sent);
    offerToKeep(qc, sent);
    if (!waiting()) return; // its live event already replaced it
    putMessage(qc, sent);
  } catch (err) {
    const left = waiting();
    if (!left) return;
    // At once, so what was written later still waits for it. When a colleague has the chat now, the server refuses it.
    if (wasJoined(err) && triesLeft > 1) return post(qc, message, queuedAt, triesLeft - 1);
    const error = apiErrorMessage(err, `No connection to ${APP_NAME}.`, SERVER_PROBLEM);
    // After a join it stays here with its clientId: an earlier try may have gone out.
    if (approved && isFinal(err) && !wasJoined(err)) {
      await takeBack(qc, left, error, err);
      return;
    }
    // It costs money, so find out whether it went out after all. The list has it then, and this copy goes.
    if (approved) refetchLatest(qc, messagesKey(left.conversationId));
    const isTooLate = apiErrorCode(err) === 'REPLY_TIME_OVER';
    // The clock of this computer still said there was time, so ask for the chat again.
    if (isTooLate) refetchLatest(qc, ['conversation', left.conversationId]);
    // Text can be copied. A file would be lost, so it stays here to be sent when the customer writes.
    if (isTooLate && file) fail(left, 'The time to answer was over.');
    else fail(left, error, isRefused(err, error));
  }
}

async function sendApproved(
  qc: QueryClient,
  conversationId: string,
  { clientId, text, approved }: Required<Pick<OutgoingMessage, 'clientId' | 'text' | 'approved'>>,
): Promise<Message> {
  // From here on the chat waits for the customer.
  const showSentAt = (sentAt: string | null): unknown => qc.setQueryData<ApprovedForChat>(approvedForKey(conversationId), (v) => v && { ...v, sentAt });
  const sentBefore = qc.getQueryData<ApprovedForChat>(approvedForKey(conversationId))?.sentAt ?? null;
  showSentAt(new Date().toISOString());
  const { id: approvedMessageId, values, isAdvertising } = approved;
  const afterId = known(conversationId, approved.afterId);
  try {
    const sent = await conversationsApi.sendApproved(conversationId, { approvedMessageId, values, text, isAdvertising, clientId, afterId, agreed: approved.agreed });
    if (sent.status !== 'FAILED') {
      mine.set(conversationId, { id: sent.id, afterId });
      const { approvedForms, setApprovedForm } = useInboxStore.getState();
      const form = approvedForms[conversationId];
      if (form && (form.afterId ?? null) === afterId) setApprovedForm(conversationId, { ...form, afterId: sent.id });
    }
    return sent;
  } catch (err) {
    showSentAt(sentBefore);
    throw err;
  } finally {
    refetchLatest(qc, approvedForKey(conversationId));
    if (approved.agreed) void qc.invalidateQueries({ queryKey: ['permission', conversationId] }); // the details show who said it
  }
}

/** The server looked at it and said no. Without an answer it may have gone out, so that is another matter. It does not look for somebody who has to sign in again. */
function isFinal(err: unknown): boolean {
  const status = apiErrorStatus(err) ?? 0;
  return status >= 400 && status < 500 && ![401, 408, 429].includes(status);
}

/**
 * An approved message that was not sent, because something has changed. Nothing was paid. It goes back into the
 * reply box, where the person sees what it is now, unless it is no longer needed or no longer there.
 */
async function takeBack(qc: QueryClient, message: OutgoingMessage, error: string, err: unknown): Promise<void> {
  const { clientId } = message;
  const usable = await usableNow(qc, message.conversationId);
  // It can have moved to another chat while we asked, or somebody else signed in.
  const left = useInboxStore.getState().outbox.find((m) => m.clientId === clientId);
  if (!left?.approved) return;
  useInboxStore.getState().dropOutgoing(clientId);
  if (backInForm(qc, left.conversationId, left.approved, usable, error, err) !== 'seen') toast.error(error);
}

function usableNow(qc: QueryClient, conversationId: string): Promise<ApprovedForChat | undefined> {
  refetchLatest(qc, ['conversation', conversationId]);
  return qc
    .fetchQuery({ queryKey: approvedForKey(conversationId), queryFn: () => conversationsApi.approved(conversationId), staleTime: 0 })
    .catch(() => undefined);
}

/** Put an approved message that the server refused into the form, with the reason. 'seen' when the person has that before them now, null when it is not there. */
function backInForm(
  qc: QueryClient,
  conversationId: string,
  { id, values, afterId, agreed }: NonNullable<OutgoingMessage['approved']>,
  usable: ApprovedForChat | undefined,
  error: string,
  err: unknown,
): 'seen' | 'back' | null {
  const code = apiErrorCode(err);
  const now = usable?.messages.find((m) => m.id === id && !m.block);
  const { approvedForms, setApprovedForm } = useInboxStore.getState();
  if (!now || code === 'CUSTOMER_WROTE' || approvedForms[conversationId]) return null;
  const chat = qc.getQueryData<Conversation>(['conversation', conversationId]);
  const who = chat ? firstName(contactName(chat.contact)) : 'This customer';
  const other = otherSentId(err);
  const isSeen = isInView(conversationId) && code !== 'DAILY_LIMIT'; // the limit has a place of its own
  const isHere = isSeen && isFree();
  setApprovedForm(conversationId, {
    id: now.id,
    name: now.name,
    values,
    agreed,
    // Only what they were told about. Whatever else came since, Send asks about.
    afterId: other ?? known(conversationId, afterId),
    refused: other
      ? `Nothing was sent. ${who} has just got another approved message. Press Send again if this one is still needed.`
      : code === 'DAILY_LIMIT' ? undefined : error,
  });
  if (isHere) focusForm();
  return isSeen ? 'seen' : 'back';
}

/** It answered one message of several. The chat left "Needs reply", though the newer ones may still wait. */
function offerToKeep(qc: QueryClient, { id, conversationId, stillWaiting: count }: Message): void {
  if (!count) return;
  const keep = async (): Promise<void> => {
    try {
      const { waitingSince } = await conversationsApi.keepWaiting(conversationId, id);
      patchConversation(qc, conversationId, { waitingSince });
      refetchLists(qc);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'The chat was not kept in “Needs reply”. Try again.'));
    }
  };
  offerUndo(conversationId, `${count} newer ${count === 1 ? 'message still waits' : 'messages still wait'}`, () => void keep(), 'Keep in Needs reply');
}

function fail(message: OutgoingMessage, error: string, refused = false): void {
  const { clientId: key, conversationId } = message;
  useInboxStore.getState().putOutgoing({ ...message, error, refused });
  useInboxStore.setState({ failure: { key, conversationId, unconfirmed: false, reason: error } });
}

/** For a message of this person that the server took but WhatsApp did not. */
export function reportFailure(message: Message): void {
  if (message.status !== 'FAILED') return;
  const { id, clientId, conversationId, unconfirmed, approved, errorMessage: reason } = message;
  useInboxStore.setState({
    failure: { key: clientId ?? id, conversationId, unconfirmed, isApproved: !!approved, reason },
  });
}

/** The server will never accept this one. A number that is off right now is another matter. */
function isRefused(err: unknown, reason: string): boolean {
  const status = apiErrorStatus(err) ?? 0;
  if (status === 400) return !reason.endsWith('so nothing was sent.');
  return [403, 404, 413, 415, 422].includes(status);
}

/**
 * Messages that were on their way when the page was closed. The server knows their clientId, so
 * sending again is safe, but only right away: later the person must decide.
 */
export function resumeOutbox(qc: QueryClient): void {
  for (const m of useInboxStore.getState().outbox) {
    if (m.error) continue;
    if (Date.now() - new Date(m.createdAt).getTime() < 2 * 60_000) deliver(qc, m);
    else useInboxStore.getState().putOutgoing({ ...m, error: `${APP_NAME} was closed before it left.` });
  }
}

/** Store a message from the server, replacing the copy we showed while it was on its way. */
export function putMessage(qc: QueryClient, message: Message): void {
  // It was deleted or changed while somebody here is answering it.
  const { quotes, setQuote } = useInboxStore.getState();
  const quoted = quotes[message.conversationId]?.message;
  if (quoted?.id === message.id) {
    const { text, label, mediaUrl } = message;
    setQuote(message.conversationId, { message: message.deleted ? null : { ...quoted, text, label, mediaUrl } });
  }
  patchLoaded<LoadedMessages>(qc, messagesKey(message.conversationId), (prev) =>
    withLiveMessage(prev, message),
  );
  if (message.clientId) useInboxStore.getState().dropOutgoing(message.clientId);
  // It may be the first answer of somebody new, which is one of the first steps.
  const isWanted = qc.getQueryData<MyFirstSteps>(['first-steps'])?.steps?.hasReplied === false;
  if (isWanted && message.direction === 'OUTBOUND') void qc.invalidateQueries({ queryKey: ['first-steps'] });
}

/** Try a message again that WhatsApp refused. */
export async function retryMessage(qc: QueryClient, message: Message): Promise<void> {
  const { id, conversationId, approved } = message;
  const ask = (triesLeft: number): Promise<Message> =>
    conversationsApi.retry(conversationId, id).catch((err: unknown) => {
      if (wasJoined(err) && triesLeft > 1) return ask(triesLeft - 1);
      throw err;
    });
  try {
    const sent = await ask(TRIES_WHEN_JOINED);
    putMessage(qc, sent);
    offerToKeep(qc, sent);
    // The button that was pressed is gone.
    if (isFree()) requestAnimationFrame(() => focusOpened());
  } catch (err) {
    const error = apiErrorMessage(err, 'Could not send it. Try again.', SERVER_PROBLEM);
    // Something is not as they saw it. The form shows what it is now, and from here on only that one sends it.
    if (approved && ['APPROVED_CHANGED', 'NOT_AGREED'].includes(apiErrorCode(err) ?? '')) {
      const form = backInForm(qc, conversationId, { ...approved, afterId: null }, await usableNow(qc, conversationId), error, err);
      if (form) useInboxStore.setState((s) => ({ putBack: { ...s.putBack, [id]: { conversationId, isSent: false } } }));
      if (form === 'seen') return;
    }
    toast.error(error);
  } finally {
    if (approved) refetchLatest(qc, approvedForKey(conversationId));
    refetchLatest(qc, messagesKey(conversationId));
    refetchLatest(qc, ['conversation', conversationId]); // the time to answer can be over
  }
}
