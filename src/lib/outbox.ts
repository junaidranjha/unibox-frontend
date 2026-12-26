import type { QueryClient } from '@tanstack/react-query';
import type { Message } from '@/types/api';
import { patchLoaded, refetchLatest } from './api/cache';
import { conversationsApi } from './api/endpoints';
import { apiErrorCode, apiErrorMessage, apiErrorStatus, SERVER_PROBLEM } from './api/errors';
import { messagesKey, withLiveMessage, type LoadedMessages } from './api/messages';
import { useInboxStore, type OutgoingMessage } from './stores/inbox.store';
import { APP_NAME } from '@/lib/brand';

/** The last send per conversation, so messages leave in the order they were written. */
const queues = new Map<string, Promise<void>>();

/** Longer than the slowest upload that can be ahead in the queue. */
const MAX_WAIT_MS = 6 * 60_000;

/** Show a message at once and send it in the background. */
export function sendMessage(
  qc: QueryClient,
  message: Pick<OutgoingMessage, 'conversationId' | 'text' | 'file'>,
): void {
  // randomUUID exists only on https and localhost.
  const clientId =
    globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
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

async function post(qc: QueryClient, message: OutgoingMessage, queuedAt: number): Promise<void> {
  const { conversationId, clientId, text, file } = message;
  const waiting = (): boolean =>
    useInboxStore.getState().outbox.some((m) => m.clientId === clientId);
  if (!waiting()) return; // signed out meanwhile
  if (Date.now() - queuedAt > MAX_WAIT_MS) {
    // The computer slept. What was right to say then may not be now, so the person decides.
    fail(message, 'It waited too long to be sent.');
    return;
  }
  try {
    const sent = file
      ? await conversationsApi.sendFile(conversationId, { file, caption: text, clientId })
      : await conversationsApi.send(conversationId, { text, clientId });
    reportFailure(sent);
    if (!waiting()) return; // its live event already replaced it
    putMessage(qc, sent);
  } catch (err) {
    if (!waiting()) return;
    const error = apiErrorMessage(err, `No connection to ${APP_NAME}.`, SERVER_PROBLEM);
    const isTooLate = apiErrorCode(err) === 'REPLY_TIME_OVER';
    // The clock of this computer still said there was time, so ask for the chat again.
    if (isTooLate) refetchLatest(qc, ['conversation', conversationId]);
    // Text can be copied. A file would be lost, so it stays here to be sent when the customer writes.
    if (isTooLate && file) fail(message, 'The time to answer was over.');
    else fail(message, error, isRefused(err, error));
  }
}

function fail(message: OutgoingMessage, error: string, refused = false): void {
  const { clientId: key, conversationId } = message;
  useInboxStore.getState().putOutgoing({ ...message, error, refused });
  useInboxStore.setState({ failure: { key, conversationId, unconfirmed: false, reason: error } });
}

/** For a message of this person that the server took but WhatsApp did not. */
export function reportFailure(message: Message): void {
  if (message.status !== 'FAILED') return;
  const { id, clientId, conversationId, unconfirmed, errorMessage: reason } = message;
  useInboxStore.setState({
    failure: { key: clientId ?? id, conversationId, unconfirmed, reason },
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
  patchLoaded<LoadedMessages>(qc, messagesKey(message.conversationId), (prev) =>
    withLiveMessage(prev, message),
  );
  if (message.clientId) useInboxStore.getState().dropOutgoing(message.clientId);
}

/** Try a message again that WhatsApp refused. */
export async function retryMessage(qc: QueryClient, message: Message): Promise<void> {
  try {
    putMessage(qc, await conversationsApi.retry(message.conversationId, message.id));
  } finally {
    refetchLatest(qc, messagesKey(message.conversationId));
    refetchLatest(qc, ['conversation', message.conversationId]); // the time to answer can be over
  }
}
