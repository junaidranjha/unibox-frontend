'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, ChevronLeft, PanelRight, RotateCcw, UserCheck, WifiOff } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { ReconnectDialog } from '@/components/numbers/reconnect-dialog';
import { IconButton } from '@/components/ui/icon-button';
import { colorOf, NumberTag } from '@/components/ui/number-mark';
import { PersonAvatar } from '@/components/ui/person-avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { patchConversation, refetchLists } from '@/lib/api/conversations';
import { conversationsApi } from '@/lib/api/endpoints';
import { apiErrorStatus, loadProblem } from '@/lib/api/errors';
import { resolveMediaUrl } from '@/lib/api/media';
import { fetchLatest, fetchMessage, loadOlder, messagesKey } from '@/lib/api/messages';
import { clockTime, contactName, dayTitle, firstName, isUnnamed } from '@/lib/format';
import { useConversationActions } from '@/lib/hooks/use-conversation-actions';
import { useFileDrop } from '@/lib/hooks/use-file-drop';
import { useFocusWhenLost } from '@/lib/hooks/use-focus-when-lost';
import { useCounts, useNumbers } from '@/lib/hooks/use-inbox-data';
import { useNow } from '@/lib/hooks/use-now';
import { useAuthStore } from '@/lib/stores/auth.store';
import { useInboxStore } from '@/lib/stores/inbox.store';
import { useUiStore } from '@/lib/stores/ui.store';
import { numberName } from '@/lib/number-name';
import { canSend, gapEvent, whyNotSent } from '@/lib/number-problems';
import { buildTimeline } from '@/lib/timeline';
import { attachFile } from '@/lib/upload';
import { formatPhone } from '@/lib/utils';
import { givenToast } from '@/lib/undo';
import { isColleaguesMark } from '@/lib/unread';
import type { Conversation, ConversationAssignmentInfo } from '@/types/api';
import { AssignmentControl } from './assignment-control';
import { Composer, focusChat } from './composer';
import { isManager, OpenChatMenu } from './conversation-menu';
import { DetailsPanel } from './details-panel';
import { CallEvent, MessageBubble, TeamNote } from './message-bubble';

/** This close to the end counts as reading the newest messages. */
const NEAR_END = 80;
const LOAD_OLDER_AT = 400;
const TOOLBAR = 52;

export function MessageThread({ conversationId }: { conversationId: string }): JSX.Element {
  const [reconnecting, setReconnecting] = useState(false);
  const focusIfLost = useFocusWhenLost(focusChat);
  const detailsOpen = useUiStore((s) => s.details);
  const numbers = useNumbers();

  const conv = useQuery({
    queryKey: ['conversation', conversationId],
    queryFn: () => conversationsApi.get(conversationId),
  });
  const related = useQuery({
    queryKey: ['related', conversationId],
    queryFn: () => conversationsApi.related(conversationId),
    staleTime: 60_000,
  });
  useMarkRead(conv.data, conv.isFetchedAfterMount);
  const drop = useFileDrop((files) => {
    if (conv.data?.status === 'RESOLVED') toast.message('Reopen this chat to send a file.');
    else attachFile(conversationId, files);
  });

  // A failed refetch keeps the old data, which must not stay on screen once access is lost.
  const lostAccess = [403, 404].includes(apiErrorStatus(conv.error) ?? 0);
  if (conv.isPending) return <LoadingChat />;
  if (!conv.data || lostAccess) {
    return (
      <section className="chat items-center justify-center">
        <div className="nothing" role="alert">
          <b>{lostAccess ? 'This chat is not available to you' : 'This chat did not load'}</b>
          {lostAccess ? 'Choose another chat from the list.' : loadProblem(conv.error)}
          {!lostAccess && (
            <button type="button" className="pill" onClick={() => void conv.refetch()}>
              Try again
            </button>
          )}
        </div>
      </section>
    );
  }

  const number = numbers.data?.find((n) => n.id === conv.data.whatsappNumberId);
  return (
    <>
      <section
        className="chat"
        data-color={colorOf(number)}
        aria-label={`Chat with ${contactName(conv.data.contact)}`}
        {...drop.handlers}
      >
        <Toolbar conversation={conv.data} related={related.data ?? []} />
        <Messages conversation={conv.data} onReconnect={() => setReconnecting(true)} />
        {drop.dropping && <div className="drop-zone">Drop a file to add it to your reply</div>}
      </section>
      {detailsOpen && <DetailsPanel conversation={conv.data} related={related.data ?? []} />}
      {reconnecting && number && (
        <ReconnectDialog
          number={number}
          onClose={() => {
            setReconnecting(false);
            focusIfLost(); // its button is gone when it worked
          }}
        />
      )}
    </>
  );
}

/** Clear "unread" for the team, and this person's own mark and what is new to them, while this person is really looking at the chat. */
function useMarkRead(conversation: Conversation | undefined, isFresh: boolean): void {
  const qc = useQueryClient();
  const mentioned = useCounts()?.mentions.includes(conversation?.id ?? '') ?? false;
  const [looking, setLooking] = useState(true);
  const id = conversation?.id;
  const unread = conversation?.unreadCount ?? 0;
  const viewerId = useAuthStore((s) => s.user?.id);
  const assignment = conversation?.assignment;
  const isNew = !!assignment?.isNew && assignment.userId === viewerId;
  // Opening the chat, or coming back to it, clears one's own mark. One that appears while they look at the
  // chat was set in another window, and stays.
  const clearsMark = useRef(true);
  const isMarked = !!conversation?.unreadMark && !isColleaguesMark(conversation, viewerId);

  useEffect(() => {
    const check = (): void => setLooking(document.visibilityState === 'visible' && document.hasFocus());
    check();
    const events: [EventTarget, string][] = [
      [window, 'focus'],
      [window, 'blur'],
      [document, 'visibilitychange'],
    ];
    events.forEach(([target, name]) => target.addEventListener(name, check));
    return () => events.forEach(([target, name]) => target.removeEventListener(name, check));
  }, []);

  useEffect(() => {
    if (!looking) clearsMark.current = true;
    else if (id && isFresh && !isMarked) clearsMark.current = false;
  }, [id, looking, isFresh, isMarked]);

  useEffect(() => {
    const unmarks = isMarked && clearsMark.current;
    if (!id || !looking || (unread === 0 && !mentioned && !isNew && !unmarks)) return;
    toast.dismiss(givenToast(id));
    conversationsApi
      .markRead(id)
      .then(() =>
        patchConversation(qc, id, {
          unreadCount: 0,
          ...(isMarked && { unreadMark: null }),
          ...(isNew && { assignment: { ...assignment, isNew: false } }),
        }),
      )
      .catch(() => undefined) // tried again when something new arrives
      .finally(() => refetchLists(qc));
    // `assignment` only matters while `isNew`, and then changes with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, looking, unread, mentioned, isNew, isMarked, qc]);
}

function Toolbar({
  conversation,
  related,
}: {
  conversation: Conversation;
  related: Conversation[];
}): JSX.Element {
  const { contact, status } = conversation;
  const numbers = useNumbers();
  const setSelected = useInboxStore((s) => s.setSelected);
  const { details, toggle } = useUiStore();
  const { setStatus } = useConversationActions();
  const name = contactName(contact);
  const resolved = status === 'RESOLVED';
  const other = related[0];
  const otherNumber = other && numbers.data?.find((n) => n.id === other.whatsappNumberId);

  return (
    <header className="toolbar chat-toolbar">
      <IconButton label="Back to chats" className="phone-only" onClick={() => setSelected(null)}>
        <ChevronLeft className="h-5 w-5" />
      </IconButton>
      <PersonAvatar name={name} size="s" />
      <div className="min-w-0 flex-1 leading-tight">
        <h2 className="cut text-sm font-bold" title={name}>
          <bdi>{name}</bdi>
        </h2>
        <div className="flex whitespace-nowrap text-[11px]">
          <span className="soft digits">
            {isUnnamed(contact) ? 'No name yet' : formatPhone(contact.waId)}
          </span>
          {otherNumber && (
            <button
              type="button"
              className="also-on phone-hidden"
              title={`Open ${firstName(name)}’s chat on ${numberName(otherNumber, numbers.data)}`}
              onClick={() => setSelected(other.id)}
            >
              <span className="soft">Also on</span>
              <NumberTag number={otherNumber} />
            </button>
          )}
        </div>
      </div>
      <AssignmentControl conversation={conversation} />
      <button
        type="button"
        className="pill"
        aria-label={resolved ? 'Reopen' : 'Resolve'}
        onClick={() => setStatus(conversation, resolved ? 'OPEN' : 'RESOLVED')}
      >
        {resolved ? <RotateCcw /> : <Check />}
        <span className="phone-hidden">{resolved ? 'Reopen' : 'Resolve'}</span>
      </button>
      <OpenChatMenu conversation={conversation} />
      <IconButton
        label="Customer details"
        className="phone-hidden"
        data-toggles="details"
        aria-pressed={details}
        onClick={() => toggle('details')}
      >
        <PanelRight className="h-4 w-4" />
      </IconButton>
    </header>
  );
}

function Messages({
  conversation,
  onReconnect,
}: {
  conversation: Conversation;
  onReconnect: () => void;
}): JSX.Element {
  const { id: conversationId } = conversation;
  const qc = useQueryClient();
  const now = useNow();
  const viewer = useAuthStore((s) => s.user);
  const numbers = useNumbers().data;
  const number = numbers?.find((n) => n.id === conversation.whatsappNumberId);
  const allOutgoing = useInboxStore((s) => s.outbox);
  const typing = useInboxStore((s) => s.typing[conversationId]);

  const messages = useQuery({
    queryKey: messagesKey(conversationId),
    queryFn: () => fetchLatest(qc, conversationId),
  });
  const notes = useQuery({
    queryKey: ['notes', conversationId],
    queryFn: () => conversationsApi.notes(conversationId),
  });
  const gaps = useQuery({
    queryKey: ['gaps', conversationId],
    queryFn: () => conversationsApi.gaps(conversationId),
  });
  const mentionable = useQuery({
    queryKey: ['mentionable', conversationId],
    queryFn: () => conversationsApi.mentionable(conversationId),
    enabled: !!notes.data?.length,
  });
  const people = useMemo(
    () => [
      ...(mentionable.data ?? []),
      ...(viewer ? [{ userId: viewer.id, name: viewer.name }] : []),
    ],
    [mentionable.data, viewer],
  );

  const items = useMemo(
    () =>
      buildTimeline({
        messages: messages.data?.items ?? [],
        hasOlder: messages.data?.hasOlder ?? false,
        notes: notes.data ?? [],
        outbox: allOutgoing.filter((m) => m.conversationId === conversationId),
        gaps: gaps.data ?? [],
        assignment: conversation.assignment,
        userId: viewer?.id,
      }),
    [messages.data, notes.data, gaps.data, allOutgoing, conversationId, conversation.assignment, viewer?.id],
  );

  // ---------- scrolling ----------

  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const lastTop = useRef(0);
  /** The first message on screen, and how far it is from the top. */
  const reading = useRef<{ row: HTMLElement; gap: number } | null>(null);
  const lastSeen = useRef('');
  const [announced, setAnnounced] = useState('');
  const [hasNew, setHasNew] = useState(false);
  const [older, setOlder] = useState<'idle' | 'loading' | 'failed'>('idle');

  /** After anything changed size: stay at the end, or keep what the person is reading in place. */
  const settle = useCallback((): void => {
    const el = scroller.current;
    if (!el) return;
    if (atEnd.current) el.scrollTop = el.scrollHeight;
    else if (reading.current?.row.isConnected) {
      el.scrollTop = reading.current.row.offsetTop - reading.current.gap;
    }
    lastTop.current = el.scrollTop;
  }, []);

  const toEnd = useCallback((): void => {
    atEnd.current = true;
    settle();
    setHasNew(false);
  }, [settle]);

  const lastItem = items[items.length - 1];
  const customer = contactName(conversation.contact);
  const loaded = !!messages.data;
  useLayoutEffect(() => {
    settle();
    if (!loaded) return;
    const before = lastSeen.current;
    lastSeen.current = lastItem?.key ?? '';
    if (!before || !lastItem || lastItem.key === before) return;
    if (!atEnd.current && !['given', 'gap'].includes(lastItem.kind)) setHasNew(true);
    if (lastItem.kind === 'message' && lastItem.message.direction === 'INBOUND') {
      setAnnounced(`${customer}: ${lastItem.message.text ?? lastItem.message.label ?? 'New message'}`);
    }
  }, [items, lastItem, loaded, customer, settle]);

  // Pictures load after their message, and the reply box grows while writing.
  useEffect(() => {
    const el = scroller.current;
    if (!el || !content.current) return;
    const watcher = new ResizeObserver(settle);
    watcher.observe(content.current);
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [settle]);

  const loadMore = useCallback(async (): Promise<void> => {
    setOlder('loading');
    try {
      await loadOlder(qc, conversationId);
      setOlder('idle');
    } catch {
      setOlder('failed');
    }
  }, [qc, conversationId]);

  function onScroll(): void {
    const el = scroller.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_END;
    // A picture that just loaded also moves the end away. Only scrolling up is a decision to leave.
    atEnd.current = near || (atEnd.current && el.scrollTop >= lastTop.current);
    lastTop.current = el.scrollTop;
    if (atEnd.current) setHasNew(false);
    else reading.current = firstOnScreen(el, content.current);
    if (el.scrollTop < LOAD_OLDER_AT && messages.data?.hasOlder && older === 'idle') void loadMore();
  }

  const getNewMediaUrl = useCallback(
    async (messageId: string): Promise<string | null> => {
      const url = (await fetchMessage(qc, conversationId, messageId))?.mediaUrl;
      return url ? resolveMediaUrl(url) : null;
    },
    [qc, conversationId],
  );

  const blocked = canSend(number)
    ? conversation.canReply
      ? null
      : conversation.replyBlock === 'TOO_LATE'
        ? `You can answer again when ${firstName(customer)} writes.`
        : `You can answer when ${firstName(customer)} writes${['NOT_SINCE', 'REFUSED'].includes(conversation.replyBlock ?? '') ? ' again' : ''}.`
    : number
      ? number.isActive
        ? whyNotSent(number, numberName(number, numbers), isManager(viewer))
        : `${numberName(number, numbers)} is turned off.`
      : null;

  return (
    <>
      <div className="relative flex min-h-0 flex-1">
        <div
          ref={scroller}
          className="messages thin-scroll"
          tabIndex={0}
          role="log"
          // New messages are read out below. Here, everything that loads would be.
          aria-live="off"
          aria-label="Messages"
          aria-busy={messages.isPending}
          onScroll={onScroll}
        >
          <div ref={content} className="messages-inner">
            {messages.isPending && <LoadingMessages />}
            {messages.isError && !messages.data && (
              <div className="nothing" role="alert">
                <b>Messages did not load</b>
                {loadProblem(messages.error)}
                <button type="button" className="pill" onClick={() => void messages.refetch()}>
                  Try again
                </button>
              </div>
            )}
            {messages.data?.hasOlder && (
              <div className="day">
                {older === 'failed' ? (
                  <button type="button" className="pill text-[var(--ink)]" onClick={() => void loadMore()}>
                    Load older messages
                  </button>
                ) : (
                  'Loading older messages…'
                )}
              </div>
            )}
            {messages.isSuccess && items.length === 0 && (
              <div className="nothing">
                <b>No messages yet</b>
                What you write below goes to {customer}.
              </div>
            )}
            {items.map((item) => {
              switch (item.kind) {
                case 'day':
                  return (
                    <div key={item.key} className="day">
                      {dayTitle(item.at, now)}
                    </div>
                  );
                case 'note':
                  return <TeamNote key={item.key} note={item.note} viewerId={viewer?.id} people={people} />;
                case 'event':
                  return <CallEvent key={item.key} message={item.message} />;
                case 'given':
                  return <Given key={item.key} given={item.given} viewerId={viewer?.id} />;
                case 'gap':
                  return (
                    <div key={item.key} className="event soft" data-long>
                      <WifiOff aria-hidden /> {gapEvent(item.gap, now)}
                    </div>
                  );
                case 'message':
                  return (
                    <MessageBubble
                      key={item.key}
                      item={item}
                      viewerId={viewer?.id}
                      blocked={blocked}
                      onPhone={!number || number.provider === 'UNOFFICIAL' || !!number.phoneApp}
                      getNewMediaUrl={getNewMediaUrl}
                    />
                  );
              }
            })}
          </div>
        </div>
        {hasNew && (
          <button type="button" className="pill new-message" onClick={toEnd}>
            New message <ChevronDown />
          </button>
        )}
      </div>
      <div role="status" className="sr-only">
        {announced}
      </div>
      <div role="status">
        {typing && (
          <div className="typing">
            <PersonAvatar name={typing.userName} size="xs" />
            {firstName(typing.userName)} is replying…
          </div>
        )}
      </div>
      <Composer
        conversation={conversation}
        number={number}
        onReconnect={onReconnect}
        // After React has shown the new message.
        onSent={() => requestAnimationFrame(toEnd)}
      />
    </>
  );
}

function Given({
  given,
  viewerId,
}: {
  given: ConversationAssignmentInfo;
  viewerId: string | undefined;
}): JSX.Element {
  const by = given.givenById === viewerId ? 'You' : given.givenByName;
  const to = given.userId === viewerId ? 'you' : given.userName;
  return (
    <div className="event soft">
      <UserCheck aria-hidden /> {by} gave {to} this chat, {clockTime(given.assignedAt)}
    </div>
  );
}

/** The first message below the toolbar, found by halving because this runs on every scroll. */
function firstOnScreen(
  scroller: HTMLElement,
  content: HTMLElement | null,
): { row: HTMLElement; gap: number } | null {
  const rows = [...(content?.querySelectorAll<HTMLElement>(':scope > :is(.bubble, .event)') ?? [])];
  const top = scroller.scrollTop + TOOLBAR;
  let from = 0;
  let to = rows.length - 1;
  while (from < to) {
    const middle = (from + to) >> 1;
    if (rows[middle]!.offsetTop + rows[middle]!.offsetHeight > top) to = middle;
    else from = middle + 1;
  }
  const row = rows[from];
  return row ? { row, gap: row.offsetTop - scroller.scrollTop } : null;
}

function LoadingMessages(): JSX.Element {
  return (
    <div className="flex flex-col gap-2" role="status" aria-label="Loading messages">
      <Skeleton className="h-9 w-2/5 rounded-[17px]" />
      <Skeleton className="h-14 w-1/2 rounded-[17px]" />
      <Skeleton className="h-9 w-1/3 self-end rounded-[17px]" />
      <Skeleton className="h-9 w-2/5 rounded-[17px]" />
    </div>
  );
}

function LoadingChat(): JSX.Element {
  return (
    <section className="chat" aria-busy="true">
      <header className="toolbar chat-toolbar">
        <Skeleton className="h-7 w-7 rounded-full" />
        <Skeleton className="h-4 w-36" />
      </header>
      <div className="messages">
        <div className="messages-inner">
          <LoadingMessages />
        </div>
      </div>
      <div className="notice h-[78px]" />
    </section>
  );
}
