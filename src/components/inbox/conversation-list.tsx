'use client';

import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlarmClock, ChevronRight, Search, SquarePen, X } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { SidebarToggle } from '@/components/dashboard/sidebar-toggle';
import { Skeleton } from '@/components/ui/skeleton';
import { loadedConversations } from '@/lib/api/conversations';
import { IconButton } from '@/components/ui/icon-button';
import { NumberName } from '@/components/ui/number-mark';
import { configApi, conversationsApi } from '@/lib/api/endpoints';
import { loadProblem } from '@/lib/api/errors';
import { plural } from '@/lib/format';
import { useFirstSteps } from '@/lib/hooks/use-first-steps';
import { useCounts, useNumbers } from '@/lib/hooks/use-inbox-data';
import { useLongPress } from '@/lib/hooks/use-long-press';
import { useFromNumbers } from '@/lib/hooks/use-new-chat';
import { useNow } from '@/lib/hooks/use-now';
import { numberName } from '@/lib/number-name';
import { isBack, isPutAside, toCome } from '@/lib/reminder';
import { useAuthStore } from '@/lib/stores/auth.store';
import { useInboxStore } from '@/lib/stores/inbox.store';
import type { Conversation, ConversationScope } from '@/types/api';
import { FirstStepsRow } from './first-steps';
import { ConversationMenu, isManager } from './conversation-menu';
import { ConversationRow } from './conversation-row';

/** With the list of all countries, so only for those who write to somebody new. */
const NewChatDialog = dynamic(() => import('./new-chat-dialog').then((m) => m.NewChatDialog), { ssr: false });

const PAGE = 50;
const SCOPES: { scope: ConversationScope; label: string }[] = [
  { scope: 'all', label: 'All' },
  { scope: 'needs-reply', label: 'Needs reply' },
  { scope: 'mine', label: 'Mine' },
  { scope: 'unassigned', label: 'Unassigned' },
];
const NOTHING: Record<ConversationScope, [string, string]> = {
  all: ['No chats yet', 'New WhatsApp messages to your numbers appear here.'],
  'needs-reply': ['Nobody is waiting', 'Chats that need an answer appear here, longest wait first.'],
  mine: ['No chats assigned to you', 'Chats you take or are given appear here.'],
  unassigned: ['Every chat has someone', 'Chats that nobody has taken yet appear here.'],
  reminders: ['No reminders', 'Open a chat and choose “Remind me” to have it come back when you need it.'],
};

function useDebounced(value: string, ms: number): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), value ? ms : 0);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

/**
 * Chats that come back because this person asked for it stand first until they are opened, and in "Mine"
 * then those that somebody gave them. An opened one keeps its place until the filter, number or search
 * changes: if it moved at once, the second click of a double-click would open the chat below it.
 */
function useSteadyOrder(
  chats: Conversation[],
  viewerId: string | undefined,
  scope: ConversationScope,
  filter: string,
  isByTime: boolean,
): Conversation[] {
  const qc = useQueryClient();
  const first = useRef<{ view: string; ids: string[] }>({ view: '', ids: [] });
  const view = `${scope} ${filter}`;
  if (first.current.view !== view) first.current = { view, ids: [] };
  if (!isByTime) return chats;
  const isFirst = (c: Conversation): boolean => isBack(c, viewerId) || (scope === 'mine' && !!c.assignment?.isNew);

  const { ids } = first.current;
  const arrived = chats.filter((c) => isFirst(c) && !ids.includes(c.id)).map((c) => c.id);
  if (arrived.length > 0) first.current.ids = [...arrived, ...ids];
  const top = first.current.ids
    // Once opened it may belong on a page of the list that is not loaded.
    .map((id) => chats.find((c) => c.id === id) ?? qc.getQueryData<Conversation>(['conversation', id]))
    .filter((c): c is Conversation => !!c && c.assignment?.userId === viewerId);
  return [...top, ...chats.filter((c) => !first.current.ids.includes(c.id))];
}

/** Somebody looks for a phone number. */
const NUMBER_PART = /^[+\d\s()-]{3,}$/;

export function ConversationList(): JSX.Element {
  const {
    selectedConversationId: openId,
    setSelected,
    numberFilter,
    setNumberFilter,
    scope,
    setScope,
    search,
    setSearch,
  } = useInboxStore();
  const viewer = useAuthStore((s) => s.user);
  const viewerId = viewer?.id;
  const numbers = useNumbers();
  const counts = useCounts();
  const now = useNow();
  const q = useDebounced(search.trim(), 250);
  const config = useQuery({ queryKey: ['public-config'], queryFn: configApi.get });
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [isStarting, setStarting] = useState(false);
  const canStart = !!useFromNumbers()?.length;

  const list = useInfiniteQuery({
    queryKey: ['conversations', { numberFilter, scope, q }] as const,
    queryFn: ({ pageParam }) =>
      conversationsApi.list({
        q: q || undefined,
        whatsappNumberId: numberFilter ?? undefined,
        scope,
        page: pageParam,
        limit: PAGE,
      }),
    initialPageParam: 1,
    getNextPageParam: ({ meta }) => (meta.page < meta.totalPages ? meta.page + 1 : undefined),
    // While typing, keep the last results instead of flashing an empty list.
    placeholderData: (previous, query) => (query?.queryKey[1].q !== q ? previous : undefined),
  });
  const isLater = scope === 'reminders';
  const ordered = useSteadyOrder(
    loadedConversations(list.data),
    viewerId,
    scope,
    `${numberFilter} ${q}`,
    !q && !isLater && scope !== 'needs-reply',
  );
  // At once, also for the ones that a colleague puts aside.
  const chats = isLater ? ordered.filter(toCome) : q ? ordered : ordered.filter((c) => !isPutAside(c, counts?.mentions));
  const scopeBefore = useRef<ConversationScope>('all');
  const { fetchNextPage, hasNextPage, isFetchingNextPage, isFetchNextPageError } = list;

  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // After a failure the person decides when to try again.
    if (!end.current || !hasNextPage || isFetchingNextPage || isFetchNextPageError) return;
    const watcher = new IntersectionObserver(
      ([entry]) => entry?.isIntersecting && void fetchNextPage(),
      { rootMargin: '600px' },
    );
    watcher.observe(end.current);
    return () => watcher.disconnect();
  }, [fetchNextPage, hasNextPage, isFetchingNextPage, isFetchNextPageError]);

  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key.toLowerCase() !== 'k' || !(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return;
      e.preventDefault();
      input.current?.focus();
      input.current?.select();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const number = numbers.data?.find((n) => n.id === numberFilter);
  // The number was deleted, or this person may no longer use it.
  const filterGone = !!numberFilter && numbers.isSuccess && !number;
  useEffect(() => {
    if (filterGone) setNumberFilter(null);
  }, [filterGone, setNumberFilter]);

  const unread = number ? counts?.unreadByNumber[number.id] ?? 0 : counts?.unread ?? 0;
  const given = number
    ? counts?.givenByNumber[number.id] ?? 0
    : Object.values(counts?.givenByNumber ?? {}).reduce((sum, n) => sum + n, 0);
  const later = number
    ? counts?.remindersByNumber[number.id] ?? 0
    : Object.values(counts?.remindersByNumber ?? {}).reduce((sum, n) => sum + n, 0);
  const news = [unread > 0 && `${unread} unread`, given > 0 && `${given} new to you`].filter(Boolean);
  const total = list.data?.pages[0]?.meta.total;
  const tabStop = [focusedId, openId].find((id) => chats.some((c) => c.id === id)) ?? chats[0]?.id;
  const menuChat = menu && chats.find((c) => c.id === menu.id);
  const rowId = (target: EventTarget): string | undefined =>
    (target as HTMLElement).closest<HTMLElement>('[data-conversation]')?.dataset.conversation;

  function open(id: string): void {
    setSelected(id);
    setFocusedId(id);
    // The open chat puts the cursor in its reply box when it appears; do the same when it is
    // already open.
    if (id === openId) document.getElementById('message-text')?.focus();
  }

  /** Arrow keys move between rows without opening them: opening clears "unread" for the team. */
  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>): void {
    const rows = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-conversation]')];
    const at = rows.indexOf(e.target as HTMLElement);
    if (at < 0) return;
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    rows[next]?.focus();
  }

  const { wasPressed, ...press } = useLongPress((target, at) => {
    const id = rowId(target);
    if (id) setMenu({ id, ...at });
  });

  function onContextMenu(e: React.MouseEvent): void {
    const id = rowId(e.target);
    if (!id) return;
    e.preventDefault();
    if (wasPressed()) return; // and has its menu already
    const row = (e.target as HTMLElement).closest('[data-conversation]')!.getBoundingClientRect();
    // From the keyboard there is no pointer position.
    setMenu({ id, x: e.clientX || row.left + 40, y: e.clientY || row.top + 40 });
  }

  const numberTitle = number && numberName(number, numbers.data);
  const narrowed = !!number || scope !== 'all';
  const noNumbers = numbers.data?.length === 0;
  const steps = useFirstSteps().state;
  // Until it is known whether the first steps are there, for which there is another start.
  const isWaiting = noNumbers && steps === undefined;
  const [nothing, hint] = q
    ? narrowed
      ? [
          'No chats found here',
          `Searched only ${[numberTitle, scope !== 'all' && `“${SCOPES.find((s) => s.scope === scope)?.label ?? 'Reminders'}”`]
            .filter(Boolean)
            .join(', ')}.`,
        ]
      : ['No chats found', 'Try another name, number or word.']
    : noNumbers
      ? isManager(viewer)
        ? ['No numbers yet', 'Connect a WhatsApp number and its chats appear here.']
        : ['No numbers yet', 'Ask an owner or admin to give you one: in Numbers, they press “…” next to it, then “Choose who can use it”. Its chats then appear here.']
    : number && scope === 'all'
      ? ['No chats yet', `New messages to ${numberTitle} appear here.`]
      : NOTHING[scope];

  return (
    <section className="chat-list" aria-label="Chats">
      <div className="toolbar">
        <SidebarToggle />
        <h1 className="min-w-0 flex-1 pl-1 text-[15px] font-bold leading-tight">
          {isLater ? <span className="cut">Reminders</span> : number ? <NumberName number={number} /> : <span className="cut">All chats</span>}
          <small className="soft digits block text-[11px] font-normal">
            {isLater
              ? `${plural(later, 'chat')}${numberTitle ? ` on ${numberTitle}` : ''}`
              : news.length > 0 ? news.join(', ') : total === undefined ? '\u00a0' : plural(total, 'chat')}
          </small>
        </h1>
        {(number || isLater) && (
          <button
            type="button"
            className="h-7 touch:h-10 rounded-full bg-[var(--fill)] px-2.5 text-xs font-medium text-primary hover:bg-[var(--fill-strong)]"
            onClick={() => (isLater ? setScope(scopeBefore.current) : setNumberFilter(null))}
          >
            {isLater ? 'Show chats' : 'Show all'}
          </button>
        )}
        {canStart && (
          <IconButton label="New chat" className="touch:h-10 touch:w-10 touch:rounded-full" onClick={() => setStarting(true)}>
            <SquarePen className="h-4 w-4" />
          </IconButton>
        )}
      </div>

      <div className="grid gap-[9px] px-3 pb-2.5">
        <label className="search">
          <Search aria-hidden="true" />
          <input
            ref={input}
            type="search"
            value={search}
            maxLength={100}
            placeholder="Search"
            aria-label="Search chats and messages"
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setSearch('');
              if (e.key !== 'ArrowDown') return;
              e.preventDefault();
              document.querySelector<HTMLElement>('[data-conversation][tabindex="0"]')?.focus();
            }}
          />
          {search ? (
            <button
              type="button"
              className="-mr-1.5 grid h-6 w-6 touch:-mr-2.5 touch:h-10 touch:w-10 place-items-center rounded-full hover:text-[var(--ink)]"
              aria-label="Clear search"
              onClick={() => {
                setSearch('');
                input.current?.focus();
              }}
            >
              <X />
            </button>
          ) : (
            <kbd className="phone-hidden font-sans text-[11px]">
              {/Mac/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}
            </kbd>
          )}
        </label>
        <div className="segments" role="group" aria-label="Filter chats">
          {SCOPES.map((s) => (
            <button
              key={s.scope}
              type="button"
              className="!px-1 touch:!px-0.5"
              aria-pressed={scope === s.scope}
              onClick={() => setScope(s.scope)}
            >
              {s.label}
              {s.scope === 'mine' && given > 0 && (
                <span className="new-tag ml-1 !px-[5px]" title={`${given} new to you`}>
                  {given > 99 ? '99+' : given}
                  <span className="sr-only"> new to you</span>
                </span>
              )}
            </button>
          ))}
        </div>
        {later > 0 && !isLater && !search && (
          <button
            type="button"
            className="later-row"
            onClick={() => {
              scopeBefore.current = scope;
              setScope('reminders');
            }}
          >
            <AlarmClock aria-hidden="true" />
            <span className="flex-1">Reminders</span>
            <span className="soft digits">
              {later}
              <span className="sr-only"> {later === 1 ? 'chat' : 'chats'}</span>
            </span>
            <ChevronRight aria-hidden="true" />
          </button>
        )}
        {!noNumbers && !isLater && !search && <FirstStepsRow />}
      </div>

      <div
        className="chat-rows thin-scroll"
        onClick={(e) => {
          const id = rowId(e.target);
          if (id) open(id);
        }}
        onKeyDown={onKeyDown}
        onFocus={(e) => {
          const id = rowId(e.target);
          if (id) setFocusedId(id);
        }}
        onContextMenu={onContextMenu}
        {...press}
      >
        {(list.isPending || isWaiting) && <LoadingRows />}
        {list.isError && !list.data && (
          <div className="nothing" role="alert">
            <b>Chats did not load</b>
            {loadProblem(list.error)}
            <button type="button" className="pill" onClick={() => void list.refetch()}>
              Try again
            </button>
          </div>
        )}
        {list.isSuccess && chats.length === 0 && !isWaiting && (
          <div className="nothing" role="status">
            <b>{nothing}</b>
            {hint}
            {q && narrowed && (
              <button
                type="button"
                className="pill"
                onClick={() => {
                  setNumberFilter(null);
                  setScope('all');
                }}
              >
                Search all chats
              </button>
            )}
            {!q && noNumbers && steps !== 'OPEN' && isManager(viewer) && (
              <Link href="/numbers" className="pill">
                Connect your first number
              </Link>
            )}
          </div>
        )}
        {chats.map((c) => (
          <ConversationRow
            key={c.id}
            conversation={c}
            number={numbers.data?.find((n) => n.id === c.whatsappNumberId)}
            viewerId={viewerId}
            open={c.id === openId}
            tabStop={c.id === tabStop}
            menuOpen={c.id === menu?.id}
            mentioned={counts?.mentions.includes(c.id) ?? false}
            search={q}
            now={now}
          />
        ))}
        {q && list.isSuccess && !hasNextPage && NUMBER_PART.test(q) && config.data?.hiddenNumbers?.enabled && (
          <p className="list-foot">Some customers hide their phone number. Find them by name or username.</p>
        )}
        {hasNextPage && (
          <div ref={end} className="p-3 text-center">
            {isFetchNextPageError ? (
              <button type="button" className="pill" onClick={() => void fetchNextPage()}>
                Load more chats
              </button>
            ) : (
              <span className="soft">Loading more…</span>
            )}
          </div>
        )}
      </div>

      {menu && menuChat && (
        <ConversationMenu conversation={menuChat} at={menu} onClose={() => setMenu(null)} />
      )}
      {isStarting && <NewChatDialog onClose={() => setStarting(false)} />}
    </section>
  );
}

function LoadingRows(): JSX.Element {
  return (
    <div role="status" aria-label="Loading chats">
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="grid h-[77px] grid-cols-[40px_1fr] gap-2.5 px-2.5 py-[9px]">
          <Skeleton className="h-10 w-10 rounded-full" />
          <div className="space-y-2 pt-1">
            <Skeleton className="h-3 w-1/2" />
            <Skeleton className="h-3 w-11/12" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}
