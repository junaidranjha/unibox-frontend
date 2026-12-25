import type { QueryClient } from '@tanstack/react-query';
import { useInboxStore } from '@/lib/stores/inbox.store';
import type { Message } from '@/types/api';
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
    items: [...loaded.items.filter((m) => !ids.has(m.id)), ...changed].sort(byTime),
  };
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
  return beyond ? loaded : withMessages(loaded, [message]);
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
