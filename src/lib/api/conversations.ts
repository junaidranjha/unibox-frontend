import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import { isBack } from '@/lib/reminder';
import { useAuthStore } from '@/lib/stores/auth.store';
import type { Conversation, ConversationScope, Paginated } from '@/types/api';
import { refetchLatest } from './cache';

export type ConversationPages = InfiniteData<Paginated<Conversation>>;

/** Change one chat wherever it is loaded, without waiting for the server. */
export function patchConversation(
  qc: QueryClient,
  id: string,
  change: Partial<Conversation>,
): void {
  qc.setQueryData<Conversation>(['conversation', id], (c) => c && { ...c, ...change });
  qc.setQueriesData<ConversationPages>({ queryKey: ['conversations'] }, (list) =>
    list && {
      ...list,
      pages: list.pages.map((page) => ({
        ...page,
        data: page.data.map((c) => (c.id === id ? { ...c, ...change } : c)),
      })),
    },
  );
}

/** Show the new state of a chat at once, moved to where it now belongs in lists by time. */
export function placeConversation(qc: QueryClient, conversation: Conversation): void {
  patchConversation(qc, conversation.id, conversation);
  const viewerId = useAuthStore.getState().user?.id;
  for (const [queryKey, list] of qc.getQueriesData<ConversationPages>({ queryKey: ['conversations'] })) {
    const { scope, q } = queryKey[1] as { scope: ConversationScope; q?: string };
    // "Needs reply" is ordered by waiting time and "Reminders" by theirs, and who belongs there is the server's decision.
    if (!list || scope === 'needs-reply' || scope === 'reminders') continue;
    // In "Mine", chats that somebody gave them and they have not opened come first.
    const isNew = (c: Conversation): number => (scope === 'mine' && c.assignment?.isNew ? 1 : 0);
    // Before all, those whose reminder is due.
    const back = (c: Conversation): string => (!q && isBack(c, viewerId) ? c.reminder!.returnedAt! : '');
    const sorted = loadedConversations(list).sort(
      (a, b) =>
        back(b).localeCompare(back(a)) || isNew(b) - isNew(a) || (b.lastMessageAt ?? '').localeCompare(a.lastMessageAt ?? ''),
    );
    qc.setQueryData<ConversationPages>(queryKey, {
      ...list,
      pages: list.pages.map((page) => ({ ...page, data: sorted.splice(0, page.data.length) })),
    });
  }
}

export function dropConversation(qc: QueryClient, id: string): void {
  for (const key of ['conversation', 'messages', 'notes', 'related', 'mentionable', 'events', 'gaps']) {
    qc.removeQueries({ queryKey: [key, id] });
  }
  qc.setQueriesData<ConversationPages>({ queryKey: ['conversations'] }, (list) =>
    list && {
      ...list,
      pages: list.pages.map((page) => ({ ...page, data: page.data.filter((c) => c.id !== id) })),
    },
  );
}

export const loadedConversations = (list: ConversationPages | undefined): Conversation[] => {
  // While pages load, a chat can move from one to the next and appear in both.
  const seen = new Set<string>();
  return (list?.pages ?? [])
    .flatMap((page) => page.data)
    .filter((c) => !seen.has(c.id) && seen.add(c.id));
};

const REFETCH_EVERY_MS = 300;
const planned = new WeakSet<QueryClient>();

/**
 * Refetch the lists and the numbers derived from them. A busy inbox asks for this many times a
 * second, so requests are combined, and less often when more pages have to be fetched again.
 */
export function refetchLists(qc: QueryClient): void {
  if (planned.has(qc)) return;
  planned.add(qc);
  const pages = Math.max(
    1,
    ...qc
      .getQueriesData<ConversationPages>({ queryKey: ['conversations'], type: 'active' })
      .map(([, list]) => list?.pages.length ?? 1),
  );
  setTimeout(() => {
    planned.delete(qc);
    refetchLatest(qc, ['conversations']);
    refetchLatest(qc, ['conversation-counts']);
    refetchLatest(qc, ['related']);
    refetchLatest(qc, ['first-waiting']);
  }, Math.min(pages * REFETCH_EVERY_MS, 3_000));
}
