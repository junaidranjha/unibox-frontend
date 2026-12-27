import type { QueryClient } from '@tanstack/react-query';
import { useInboxStore } from '@/lib/stores/inbox.store';
import type { Message } from '@/types/api';
import { patchLoaded } from './cache';
import { conversationsApi } from './endpoints';

const PAGE = 50;

/** The loaded, unbroken end of a chat, oldest first. */
export interface LoadedMessages {
  items: Message[];
  hasOlder: boolean;
}

export const messagesKey = (conversationId: string) => ['messages', conversationId] as const;

const byTime = (a: Message, b: Message): number =>
  a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : 1;

/** Add or replace messages. Sorts again, because a message that is retried moves to the end. */
export function withMessages(loaded: LoadedMessages, changed: Message[]): LoadedMessages {
  const ids = new Set(changed.map((m) => m.id));
  return {
    ...loaded,
    items: [...requote(loaded.items, changed).filter((m) => !ids.has(m.id)), ...changed].sort(byTime),
  };
}

/** The quotes of a message that was changed or deleted say what it says now. */
function requote(items: Message[], changed: Message[]): Message[] {
  return items.map((m) => {
    const original = m.quote?.message && changed.find((c) => c.id === m.quote!.message!.id);
    if (!original) return m;
    const { text, label, mediaUrl } = original;
    return { ...m, quote: { message: original.deleted ? null : { ...m.quote!.message!, text, label, mediaUrl } } };
  });
}

export const findMessage = (qc: QueryClient, conversationId: string, id: string): Message | undefined =>
  qc.getQueryData<LoadedMessages>(messagesKey(conversationId))?.items.find((m) => m.id === id);

/** Show a change to a loaded message before the server has confirmed it. */
export function changeMessage(qc: QueryClient, { id, conversationId }: Message, change: Partial<Message>): void {
  patchLoaded<LoadedMessages>(qc, messagesKey(conversationId), (now) => ({
    ...now,
    items: now.items.map((m) => (m.id === id ? { ...m, ...change } : m)),
  }));
}

/** Add or replace one message that came by itself, for example from a live event. */
export function withLiveMessage(loaded: LoadedMessages, message: Message): LoadedMessages {
  const [oldest] = loaded.items;
  // Older than what is loaded: showing it would hide the gap in between. Scrolling up loads it.
  const beyond =
    loaded.hasOlder &&
    oldest &&
    byTime(message, oldest) < 0 &&
    !loaded.items.some((m) => m.id === message.id);
  return beyond ? { ...loaded, items: requote(loaded.items, [message]) } : withMessages(loaded, [message]);
}

/** Fetch the newest messages and keep the older ones someone already scrolled up to. */
export async function fetchLatest(qc: QueryClient, conversationId: string): Promise<LoadedMessages> {
  const current = (): LoadedMessages | undefined =>
    qc.getQueryData<LoadedMessages>(messagesKey(conversationId));
  const before = new Set(current()?.items);
  const answer = await conversationsApi.listMessages(conversationId, { limit: PAGE });
  const loaded = current();

  // The answer may be from just before a message that arrived or changed meanwhile.
  let fresh: LoadedMessages = { items: answer, hasOlder: answer.length === PAGE };
  for (const m of loaded?.items ?? []) if (!before.has(m)) fresh = withLiveMessage(fresh, m);
  const { dropOutgoing } = useInboxStore.getState();
  for (const m of fresh.items) if (m.clientId) dropOutgoing(m.clientId);

  const latest = fresh.items;
  const oldest = latest[0];
  if (!loaded || !oldest || !fresh.hasOlder) return fresh;

  // A message that was tried again moved to the end: its old copy is not older, nor an overlap.
  const ids = new Set(latest.map((m) => m.id));
  const older = loaded.items.filter((m) => byTime(m, oldest) < 0 && !ids.has(m.id));
  // If nothing overlaps, messages in between were missed: start again rather than hide a gap.
  const overlaps = loaded.items.some((m) => latest.some((l) => l.id === m.id && l.createdAt === m.createdAt));
  if (!overlaps || older.length === 0) return fresh;
  return { items: [...older, ...latest], hasOlder: loaded.hasOlder };
}

export async function loadOlder(qc: QueryClient, conversationId: string): Promise<void> {
  const loaded = qc.getQueryData<LoadedMessages>(messagesKey(conversationId));
  const oldest = loaded?.items[0];
  if (!loaded?.hasOlder || !oldest) return;
  const page = await conversationsApi.listMessages(conversationId, { limit: PAGE, before: oldest.id });
  qc.setQueryData<LoadedMessages>(messagesKey(conversationId), (now) =>
    // Reloaded meanwhile with another start: this page would leave a gap.
    now && now.items[0]?.id === oldest.id
      ? { items: withMessages(now, page).items, hasOlder: page.length === PAGE }
      : now,
  );
}

/** Load everything back to one message, so that what is loaded stays unbroken. A failure changes nothing. */
export async function loadBackTo(qc: QueryClient, conversationId: string, messageId: string): Promise<void> {
  const start = qc.getQueryData<LoadedMessages>(messagesKey(conversationId))?.items[0];
  if (!start) return;
  const found: Message[] = [];
  do {
    const before = found[0]?.id ?? start.id;
    const page = await conversationsApi.listMessages(conversationId, { from: messageId, before });
    if (page.length === 0) break;
    found.unshift(...page);
  } while (found[0].id !== messageId);
  qc.setQueryData<LoadedMessages>(messagesKey(conversationId), (now) =>
    // Reloaded meanwhile with a later start: this would leave a gap.
    now?.items.some((m) => m.id === start.id) ? withMessages(now, found) : now,
  );
}

/** Fetch one message again, for a newly signed media link. */
export async function fetchMessage(
  qc: QueryClient,
  conversationId: string,
  messageId: string,
): Promise<Message | undefined> {
  const items = qc.getQueryData<LoadedMessages>(messagesKey(conversationId))?.items ?? [];
  const next = items[items.findIndex((m) => m.id === messageId) + 1];
  const [message] = await conversationsApi.listMessages(conversationId, { limit: 1, before: next?.id });
  if (message?.id !== messageId) return undefined;
  qc.setQueryData<LoadedMessages>(
    messagesKey(conversationId),
    (now) => now && withMessages(now, [message]),
  );
  return message;
}
